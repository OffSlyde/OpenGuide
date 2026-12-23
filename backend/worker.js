import { createMission, createMissionFromTask, getMission, listMissions } from "./core/mission-service.mjs";
import { validatePassword } from "./core/password-policy.mjs";
import { createVerificationToken, hashVerificationToken, isVerificationTokenUsable } from "./core/email-verification.mjs";
import { generateTotpSecret, generateTotpCode, verifyTotpCode, encryptTotpSecret, decryptTotpSecret, hashRecoveryCode, generateRecoveryCodes } from "./core/totp.mjs";
import { resumeMission } from "./core/mission-recovery.mjs";
import { createResearchMission } from "./core/research-mission.mjs";
import { createCloudflareAiProvider } from "./core/providers.mjs";

const ORIGIN = "https://openguide.7dwmf9z454.workers.dev";
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const SESSION_DAYS = 30;
const encoder = new TextEncoder();
const json = (data, status=200, headers={}) => Response.json(data,{status,headers});
const cors = { "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Credentials":"true", "Access-Control-Allow-Methods":"GET, POST, PUT, DELETE, OPTIONS", "Access-Control-Allow-Headers":"Content-Type, Idempotency-Key", "Vary":"Origin" };
function response(data,status=200,extra={}) { return json(data,status,{...cors,...extra}); }
function cookie(name,value,age) { return name+"="+value+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+age; }
function randomToken(bytes=32) { const b=crypto.getRandomValues(new Uint8Array(bytes)); return btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,""); }
async function sha256(value) { const digest=await crypto.subtle.digest("SHA-256",encoder.encode(value)); return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join(""); }
async function passwordHash(password,salt) {
  const key=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:Uint8Array.from(atob(salt.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(salt.length/4)*4,"=")),c=>c.charCodeAt(0)),iterations:100000,hash:"SHA-256"},key,256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
async function currentUser(request,env) {
  const token=(request.headers.get("Cookie")||"").split(";").map(v=>v.trim()).find(v=>v.startsWith("og_session="))?.slice(11);
  if(!token)return null;
  const hash=await sha256(token);
  const row=await env.DB.prepare("SELECT users.id, users.email, users.created_at, users.first_name AS firstName, users.last_name AS lastName, users.display_name AS displayName, users.profession, users.bio FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>? AND COALESCE(users.email_verification_required,0)=0").bind(hash,new Date().toISOString()).first();
  return row||null;
}
async function createSession(userId,env) {
  const token=randomToken();
  const now=new Date();
  const expires=new Date(now.getTime()+SESSION_DAYS*86400000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),userId,await sha256(token),expires,now.toISOString()).run();
  return token;
}
async function sendVerificationEmail(env,email,token) {
  if(!env.BREVO_API_KEY || !env.MAIL_FROM || !env.APP_URL) throw new Error("Service e-mail non configuré.");
  const verifyUrl=new URL("/api/auth/verify-email",env.API_URL||"https://openguide-api.7dwmf9z454.workers.dev");
  verifyUrl.searchParams.set("token",token);
  const result=await fetch("https://api.brevo.com/v3/smtp/email",{
    method:"POST",
    headers:{"accept":"application/json","api-key":env.BREVO_API_KEY,"content-type":"application/json"},
    body:JSON.stringify({
      sender:{email:env.MAIL_FROM,name:"OpenGuide"},
      to:[{email}],
      subject:"Confirmez votre adresse e-mail — OpenGuide",
      textContent:"Pour confirmer votre adresse e-mail OpenGuide, ouvrez ce lien (valable 30 minutes) : "+verifyUrl.toString()+"\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message."
    })
  });
  if(!result.ok) throw new Error("Échec du fournisseur e-mail : "+result.status);
}
async function authRoute(request,env,path,url) {
  if((path==="/api/auth/register" || path==="/api/auth/login" || path==="/api/auth/resend-verification" || path==="/api/auth/mfa/verify" || path==="/api/auth/mfa/enroll/confirm" || path==="/api/auth/mfa/disable") && request.method==="POST") {
    const ip=request.headers.get("CF-Connecting-IP")||"unknown";
    const allowed=await env.AUTH_LIMITER.limit({key:ip+":"+path});
    if(!allowed.success)return response({error:"Trop de tentatives. Attends une minute avant de réessayer."},429);
  }
  if(path==="/api/auth/register" && request.method==="POST") {
    const body=await request.json();
    const email=String(body.email||"").trim().toLowerCase();
    const password=String(body.password||"");
    const firstName=String(body.firstName||"").trim(),lastName=String(body.lastName||"").trim(),displayName=String(body.displayName||"").trim(),profession=String(body.profession||"").trim();
    if(firstName.length<1||firstName.length>60||lastName.length<1||lastName.length>60)return response({error:"Indique ton prénom et ton nom (60 caractères maximum chacun)."},400);
    if(displayName.length<2||displayName.length>60||profession.length>100)return response({error:"Nom public ou profession invalide."},400);
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return response({error:"Adresse e-mail invalide."},400);
    const passwordCheck=validatePassword(password);
    if(!passwordCheck.valid)return response({error:passwordCheck.error},400);
    if(!env.BREVO_API_KEY || !env.MAIL_FROM || !env.APP_URL)return response({error:"La confirmation e-mail n'est pas encore configurée. Réessaie ultérieurement."},503);
    const exists=await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
    if(exists)return response({ok:true,verificationRequired:true,message:"Si cette adresse peut être utilisée, un e-mail de confirmation va être envoyé."},202);
    const id=crypto.randomUUID(),salt=randomToken(16),hash=await passwordHash(password,salt),now=new Date().toISOString();
    const verification=await createVerificationToken();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id,email,password_hash,created_at,first_name,last_name,display_name,profession,email_verification_required) VALUES (?,?,?,?,?,?,?,?,1)").bind(id,email,salt+":"+hash,now,firstName,lastName,displayName,profession),
      env.DB.prepare("INSERT INTO email_verification_tokens (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),id,verification.tokenHash,verification.expiresAt,now)
    ]);
    try { await sendVerificationEmail(env,email,verification.token); }
    catch(error) {
      await env.DB.prepare("DELETE FROM users WHERE id=? AND email_verification_required=1").bind(id).run();
      console.error("OpenGuide verification email unavailable",error?.message||error);
      return response({error:"Impossible d'envoyer l'e-mail de confirmation. Aucun compte n'a été créé ; réessaie plus tard."},503);
    }
    return response({ok:true,verificationRequired:true,message:"Si cette adresse peut être utilisée, un e-mail de confirmation va être envoyé."},202);
  }
  if(path==="/api/auth/resend-verification" && request.method==="POST") {
    const body=await request.json(),email=String(body.email||"").trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return response({error:"Adresse e-mail invalide."},400);
    const generic={ok:true,message:"Si un compte en attente correspond à cette adresse, un nouveau lien sera envoyé."};
    if(!env.BREVO_API_KEY||!env.MAIL_FROM||!env.APP_URL)return response(generic,200);
    const user=await env.DB.prepare("SELECT id FROM users WHERE email=? AND email_verification_required=1").bind(email).first();
    if(!user)return response(generic,200);
    const now=new Date().toISOString();
    const recent=await env.DB.prepare("SELECT id FROM email_verification_tokens WHERE user_id=? AND created_at>? ORDER BY created_at DESC LIMIT 1").bind(user.id,new Date(Date.now()-60*1000).toISOString()).first();
    if(recent)return response(generic,200);
    const verification=await createVerificationToken();
    await env.DB.batch([
      env.DB.prepare("UPDATE email_verification_tokens SET used_at=? WHERE user_id=? AND used_at IS NULL").bind(now,user.id),
      env.DB.prepare("INSERT INTO email_verification_tokens (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),user.id,verification.tokenHash,verification.expiresAt,now)
    ]);
    try{await sendVerificationEmail(env,email,verification.token);}catch(error){console.error("OpenGuide verification resend failed",error?.message||error);}
    return response(generic,200);
  }
  if(path==="/api/auth/verify-email" && request.method==="GET") {
    const token=url.searchParams.get("token")||"";
    let tokenHash;
    try{tokenHash=await hashVerificationToken(token);}catch{return Response.redirect(new URL("/?verification=invalid",env.APP_URL||ORIGIN).toString(),302);}
    const row=await env.DB.prepare("SELECT t.id,t.user_id AS userId,t.token_hash AS tokenHash,t.expires_at AS expiresAt,t.used_at AS usedAt,u.email_verification_required AS required FROM email_verification_tokens t JOIN users u ON u.id=t.user_id WHERE t.token_hash=?").bind(tokenHash).first();
    const valid=row&&Number(row.required)===1&&await isVerificationTokenUsable({token,tokenHash:row.tokenHash,expiresAt:row.expiresAt,usedAt:row.usedAt});
    if(!valid)return Response.redirect(new URL("/?verification=invalid",env.APP_URL||ORIGIN).toString(),302);
    const now=new Date().toISOString();
    const changed=await env.DB.prepare("UPDATE email_verification_tokens SET used_at=? WHERE id=? AND used_at IS NULL AND expires_at>?").bind(now,row.id,now).run();
    if(!changed.meta?.changes)return Response.redirect(new URL("/?verification=invalid",env.APP_URL||ORIGIN).toString(),302);
    await env.DB.prepare("UPDATE users SET email_verified_at=?,email_verification_required=0 WHERE id=? AND email_verification_required=1").bind(now,row.userId).run();
    return Response.redirect(new URL("/?verification=success",env.APP_URL||ORIGIN).toString(),302);
  }
  if(path==="/api/auth/mfa/status" && request.method==="GET") {
    const user=await currentUser(request,env);if(!user)return response({error:"Connexion requise."},401);
    const row=await env.DB.prepare("SELECT totp_enabled_at AS enabled FROM users WHERE id=?").bind(user.id).first();
    return response({enabled:!!row?.enabled},200);
  }
  if(path==="/api/auth/mfa/enroll/start" && request.method==="POST") {
    const user=await currentUser(request,env);if(!user)return response({error:"Connexion requise."},401);
    if(!env.TOTP_ENCRYPTION_KEY)return response({error:"La configuration sécurisée du MFA sera finalisée avant activation."},503);
    const existing=await env.DB.prepare("SELECT totp_enabled_at AS enabled FROM users WHERE id=?").bind(user.id).first();if(existing?.enabled)return response({error:"Le MFA est déjà activé. Désactive-le après réauthentification avant de le reconfigurer."},409);
    const secret=generateTotpSecret(),ciphertext=await encryptTotpSecret(secret,env.TOTP_ENCRYPTION_KEY);
    const saved=await env.DB.prepare("UPDATE users SET totp_secret_ciphertext=?,totp_last_step=-1 WHERE id=? AND totp_enabled_at IS NULL").bind(ciphertext,user.id).run();if(!saved.meta?.changes)return response({error:"Impossible de démarrer la configuration MFA."},409);
    const issuer="OpenGuide",label=encodeURIComponent(issuer+":"+user.email);
    const uri="otpauth://totp/"+label+"?secret="+secret+"&issuer="+encodeURIComponent(issuer)+"&algorithm=SHA1&digits=6&period=30";
    return response({secret,otpauthUri:uri,manualEntryKey:secret},200);
  }
  if(path==="/api/auth/mfa/enroll/confirm" && request.method==="POST") {
    const user=await currentUser(request,env);if(!user)return response({error:"Connexion requise."},401);
    if(!env.TOTP_ENCRYPTION_KEY)return response({error:"MFA non configuré."},503);
    const body=await request.json(),row=await env.DB.prepare("SELECT totp_secret_ciphertext AS secret,totp_enabled_at AS enabled FROM users WHERE id=?").bind(user.id).first();
    if(!row?.secret||row.enabled)return response({error:"Aucune inscription MFA en attente."},409);
    const secret=await decryptTotpSecret(row.secret,env.TOTP_ENCRYPTION_KEY),step=await verifyTotpCode(secret,body.code,{window:1});
    if(step===null)return response({error:"Code invalide ou expiré."},400);
    const codes=generateRecoveryCodes(),now=new Date().toISOString();
    const enabled=await env.DB.prepare("UPDATE users SET totp_enabled_at=?,totp_last_step=? WHERE id=? AND totp_enabled_at IS NULL").bind(now,step,user.id).run();
    if(!enabled.meta?.changes)return response({error:"Le MFA a déjà été activé. Recharge les paramètres."},409);
    const recoveryHashes=await Promise.all(codes.map(hashRecoveryCode));
    await env.DB.batch(codes.map((code,index)=>env.DB.prepare("INSERT INTO mfa_recovery_codes (id,user_id,code_hash,created_at) VALUES (?,?,?,?)").bind(crypto.randomUUID(),user.id,recoveryHashes[index],now)));
    return response({enabled:true,recoveryCodes:codes},200);
  }
  if(path==="/api/auth/mfa/disable" && request.method==="POST") {
    const user=await currentUser(request,env);if(!user)return response({error:"Connexion requise."},401);
    const body=await request.json(),row=await env.DB.prepare("SELECT password_hash,totp_secret_ciphertext AS secret,totp_last_step AS lastStep FROM users WHERE id=?").bind(user.id).first();
    if(!row?.secret||!env.TOTP_ENCRYPTION_KEY)return response({error:"MFA non activé."},409);
    const [salt,stored]=row.password_hash.split(":");if(await passwordHash(String(body.password||""),salt)!==stored)return response({error:"Mot de passe incorrect."},401);
    const secret=await decryptTotpSecret(row.secret,env.TOTP_ENCRYPTION_KEY),step=await verifyTotpCode(secret,body.code,{window:1,lastStep:Number(row.lastStep)});
    if(step===null)return response({error:"Code MFA invalide."},400);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET totp_secret_ciphertext=NULL,totp_enabled_at=NULL,totp_last_step=-1 WHERE id=?").bind(user.id),
      env.DB.prepare("DELETE FROM mfa_recovery_codes WHERE user_id=?").bind(user.id)
    ]);
    return response({disabled:true},200);
  }
  if(path==="/api/auth/mfa/verify" && request.method==="POST") {
    const body=await request.json(),challenge=String(body.challenge||"");
    if(challenge.length<32||challenge.length>128)return response({error:"Session MFA invalide."},400);
    const digest=await sha256(challenge),now=new Date().toISOString();
    const row=await env.DB.prepare("SELECT c.id,c.user_id AS userId,u.email,u.totp_secret_ciphertext AS secret,u.totp_last_step AS lastStep FROM mfa_login_challenges c JOIN users u ON u.id=c.user_id WHERE c.token_hash=? AND c.used_at IS NULL AND c.expires_at>? AND u.totp_enabled_at IS NOT NULL").bind(digest,now).first();
    if(!row||!env.TOTP_ENCRYPTION_KEY)return response({error:"Code invalide ou session MFA expirée."},401);
    const secret=await decryptTotpSecret(row.secret,env.TOTP_ENCRYPTION_KEY);
    let step=await verifyTotpCode(secret,body.code,{window:1,lastStep:Number(row.lastStep)});
    if(step===null&&typeof body.recoveryCode==="string"){
      const recoveryHash=await hashRecoveryCode(body.recoveryCode);
      const recovery=await env.DB.prepare("SELECT id FROM mfa_recovery_codes WHERE user_id=? AND code_hash=? AND used_at IS NULL").bind(row.userId,recoveryHash).first();
      if(recovery){const used=await env.DB.prepare("UPDATE mfa_recovery_codes SET used_at=? WHERE id=? AND used_at IS NULL").bind(now,recovery.id).run();if(used.meta?.changes)step=Number(row.lastStep)+1;}
    }
    if(step===null)return response({error:"Code MFA invalide."},401);
    const claimed=await env.DB.prepare("UPDATE mfa_login_challenges SET used_at=? WHERE id=? AND used_at IS NULL AND expires_at>?").bind(now,row.id,now).run();
    if(!claimed.meta?.changes)return response({error:"Session MFA déjà utilisée."},401);
    if(!body.recoveryCode){const advanced=await env.DB.prepare("UPDATE users SET totp_last_step=? WHERE id=? AND totp_last_step<?").bind(step,row.userId,step).run();if(!advanced.meta?.changes)return response({error:"Ce code a déjà été utilisé."},401);}
    const session=await createSession(row.userId,env);
    return response({user:{id:row.userId,email:row.email}},200,{"Set-Cookie":cookie("og_session",session,SESSION_DAYS*86400)});
  }
  if(path==="/api/auth/login" && request.method==="POST") {
    const body=await request.json();
    const email=String(body.email||"").trim().toLowerCase(),password=String(body.password||"");
    const user=await env.DB.prepare("SELECT id,email,password_hash,email_verification_required FROM users WHERE email=?").bind(email).first();
    if(!user)return response({error:"Adresse e-mail ou mot de passe incorrect."},401);
    const [salt,stored]=user.password_hash.split(":");
    const actual=await passwordHash(password,salt);
    if(actual!==stored)return response({error:"Adresse e-mail ou mot de passe incorrect."},401);
    if(Number(user.email_verification_required)===1)return response({error:"Confirme ton adresse e-mail avant de te connecter.",code:"EMAIL_VERIFICATION_REQUIRED"},403);
    const mfa=await env.DB.prepare("SELECT totp_enabled_at AS enabled FROM users WHERE id=?").bind(user.id).first();
    if(mfa?.enabled){const challenge=randomToken(32),created=new Date(),expires=new Date(created.getTime()+5*60*1000).toISOString();await env.DB.prepare("INSERT INTO mfa_login_challenges (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),user.id,await sha256(challenge),expires,created.toISOString()).run();return response({mfaRequired:true,challenge,expiresAt:expires},202);}
    const token=await createSession(user.id,env);
    return response({user:{id:user.id,email:user.email}},200,{"Set-Cookie":cookie("og_session",token,SESSION_DAYS*86400)});
  }
  if(path==="/api/auth/logout" && request.method==="POST") {
    const token=(request.headers.get("Cookie")||"").split(";").map(v=>v.trim()).find(v=>v.startsWith("og_session="))?.slice(11);
    if(token)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha256(token)).run();
    return response({ok:true},200,{"Set-Cookie":cookie("og_session","",0)});
  }
  if(path==="/api/auth/me" && request.method==="GET") {
    const user=await currentUser(request,env);
    return user?response({user}):response({user:null},401);
  }
  if(path==="/api/profile" && request.method==="GET") {
    const user=await currentUser(request,env);
    if(!user)return response({error:"Connexion requise."},401);
    const profile=await env.DB.prepare("SELECT id,email,first_name AS firstName,last_name AS lastName,display_name AS displayName,profession,bio,avatar_data AS avatarData FROM users WHERE id=?").bind(user.id).first();
    return response({profile});
  }
  if(path==="/api/profile" && request.method==="PUT") {
    const user=await currentUser(request,env);
    if(!user)return response({error:"Connexion requise."},401);
    const body=await request.json();
    const firstName=String(body.firstName||"").trim(),lastName=String(body.lastName||"").trim();
    const displayName=String(body.displayName||"").trim(),profession=String(body.profession||"").trim(),bio=String(body.bio||"").trim();
    const avatarData=String(body.avatarData||"");
    if(firstName.length<1||firstName.length>60||lastName.length<1||lastName.length>60)return response({error:"Prénom et nom obligatoires (60 caractères maximum)."},400);
    if(displayName.length<2||displayName.length>60||profession.length>100||bio.length>500)return response({error:"Nom public, profession ou présentation trop longue."},400);
    if(avatarData && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(avatarData)||avatarData.length>260000))return response({error:"Photo invalide. Choisis une image de moins de 180 Ko après compression."},400);
    await env.DB.prepare("UPDATE users SET first_name=?,last_name=?,display_name=?,profession=?,bio=?,avatar_data=? WHERE id=?").bind(firstName,lastName,displayName,profession,bio,avatarData,user.id).run();
    const profile=await env.DB.prepare("SELECT id,email,first_name AS firstName,last_name AS lastName,display_name AS displayName,profession,bio,avatar_data AS avatarData FROM users WHERE id=?").bind(user.id).first();
    return response({ok:true,profile});
  }
  return null;
}
async function logOrganizationActivity(env,organizationId,actorId,action,targetType="",targetId="",details="") {
  await env.DB.prepare("INSERT INTO organization_activity (id,organization_id,actor_user_id,action,target_type,target_id,details,created_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(),organizationId,actorId,action,targetType,targetId,String(details).slice(0,240),new Date().toISOString()).run();
}

async function organizationRoute(request,env,path) {
  const user=await currentUser(request,env);
  if(!user)return response({error:"Connexion requise."},401);
  const membership=await env.DB.prepare("SELECT o.id,o.name,o.owner_user_id AS ownerUserId,m.role FROM organization_members m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=?").bind(user.id).first();
  if(path==="/api/organization" && request.method==="GET") {
    if(!membership)return response({organization:null,members:[],posts:[]});
    const [members,posts,comments,sharedProjects,sharedDocuments]=await Promise.all([
      env.DB.prepare("SELECT u.id,u.display_name AS displayName,u.first_name AS firstName,u.last_name AS lastName,u.profession,u.avatar_data AS avatarData,m.role,m.joined_at AS joinedAt FROM organization_members m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? ORDER BY m.joined_at").bind(membership.id).all(),
      env.DB.prepare("SELECT p.id,p.title,p.body,p.created_at AS createdAt,p.updated_at AS updatedAt,COALESCE(NULLIF(u.display_name,''),NULLIF(u.first_name,''),'Membre') AS authorName,u.profession AS authorProfession,u.avatar_data AS authorAvatar,p.user_id AS userId FROM shared_posts p JOIN users u ON u.id=p.user_id WHERE p.organization_id=? ORDER BY p.created_at DESC LIMIT 100").bind(membership.id).all(),
      env.DB.prepare("SELECT c.id,c.post_id AS postId,c.body,c.created_at AS createdAt,COALESCE(NULLIF(u.display_name,''),NULLIF(u.first_name,''),'Membre') AS authorName,u.avatar_data AS authorAvatar,c.user_id AS userId FROM shared_comments c JOIN users u ON u.id=c.user_id WHERE c.organization_id=? ORDER BY c.created_at ASC").bind(membership.id).all(),
      env.DB.prepare("SELECT id,name,description,created_at AS createdAt,updated_at AS updatedAt FROM shared_projects WHERE organization_id=? ORDER BY updated_at DESC").bind(membership.id).all(),
      env.DB.prepare("SELECT d.id,d.shared_project_id AS projectId,d.title,d.body,d.created_at AS createdAt,d.updated_at AS updatedAt,COALESCE(NULLIF(u.display_name,''),NULLIF(u.first_name,''),'Membre') AS authorName,u.avatar_data AS authorAvatar,d.user_id AS userId FROM shared_documents d JOIN users u ON u.id=d.user_id WHERE d.organization_id=? ORDER BY d.updated_at DESC LIMIT 500").bind(membership.id).all()
    ]);
    const commentsByPost={};for(const comment of comments.results||[]){(commentsByPost[comment.postId] ||= []).push(comment);}
    return response({organization:membership,members:members.results||[],posts:(posts.results||[]).map(post=>({...post,comments:commentsByPost[post.id]||[]})),sharedProjects:sharedProjects.results||[],sharedDocuments:sharedDocuments.results||[]});
  }
  if(path==="/api/organization/activity" && request.method==="GET") {
    if(!membership)return response({activities:[]});
    const rows=await env.DB.prepare("SELECT a.id,a.action,a.target_type AS targetType,a.target_id AS targetId,a.details,a.created_at AS createdAt,COALESCE(NULLIF(u.display_name,''),NULLIF(u.first_name,''),'Ancien membre') AS actorName,u.avatar_data AS actorAvatar FROM organization_activity a LEFT JOIN users u ON u.id=a.actor_user_id WHERE a.organization_id=? ORDER BY a.created_at DESC LIMIT 100").bind(membership.id).all();
    return response({activities:rows.results||[]});
  }
  if(path==="/api/organization/create" && request.method==="POST") {
    if(membership)return response({error:"Ce compte appartient déjà à une entreprise."},409);
    const body=await request.json();const name=String(body.name||"").trim();
    if(name.length<2||name.length>80)return response({error:"Le nom de l’entreprise doit contenir entre 2 et 80 caractères."},400);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO organizations (id,name,owner_user_id,created_at) VALUES (?,?,?,?)").bind(id,name,user.id,now),
      env.DB.prepare("INSERT INTO organization_members (organization_id,user_id,role,joined_at) VALUES (?,?,?,?)").bind(id,user.id,"owner",now)
    ]);
    return response({ok:true,organization:{id,name,role:"owner"}},201);
  }
  if(path==="/api/organization" && request.method==="DELETE") {
    if(!membership||membership.role!=="owner"||membership.ownerUserId!==user.id)return response({error:"Seul le responsable peut supprimer l’espace de l’entreprise."},403);
    const result=await env.DB.prepare("DELETE FROM organizations WHERE id=? AND owner_user_id=?").bind(membership.id,user.id).run();
    if(!result.meta?.changes)return response({error:"Espace introuvable."},404);
    return response({ok:true});
  }
  if(path.startsWith("/api/organization/members/")) {
    const parts=path.split("/").filter(Boolean), targetId=parts[3];
    if(!membership||!targetId||targetId===user.id)return response({error:"Action non autorisée."},403);
    const target=await env.DB.prepare("SELECT role FROM organization_members WHERE organization_id=? AND user_id=?").bind(membership.id,targetId).first();
    if(!target)return response({error:"Membre introuvable dans cet espace."},404);
    if(target.role==="owner")return response({error:"Le responsable ne peut pas être retiré ou rétrogradé."},403);
    if(parts[4]==="role" && request.method==="PUT") {
      if(!["owner","admin"].includes(membership.role))return response({error:"Seuls le responsable et les administrateurs peuvent gérer les rôles."},403);
      const body=await request.json(),role=String(body.role||"");
      if(!["admin","moderator","member"].includes(role))return response({error:"Rôle invalide."},400);
      await env.DB.prepare("UPDATE organization_members SET role=? WHERE organization_id=? AND user_id=? AND role<>'owner'").bind(role,membership.id,targetId).run();
      await logOrganizationActivity(env,membership.id,user.id,"role_changed","member",targetId,"Rôle défini : "+role);
      return response({ok:true,role});
    }
    if(parts.length===4 && request.method==="DELETE") {
      const allowed=membership.role==="owner" || (membership.role==="admin" && ["admin","moderator","member"].includes(target.role)) || (membership.role==="moderator" && target.role==="member");
      if(!allowed)return response({error:"Tu n’as pas les droits pour retirer ce membre."},403);
      await env.DB.prepare("DELETE FROM organization_members WHERE organization_id=? AND user_id=? AND role<>'owner'").bind(membership.id,targetId).run();
      await logOrganizationActivity(env,membership.id,user.id,"member_removed","member",targetId,"Membre retiré de l’espace");
      return response({ok:true});
    }
  }
  if(path==="/api/organization/invites" && request.method==="GET") {
    if(!membership||!["owner","admin"].includes(membership.role))return response({error:"Accès réservé au responsable et aux administrateurs."},403);
    const rows=await env.DB.prepare("SELECT i.id,i.expires_at AS expiresAt,i.max_uses AS maxUses,i.uses,i.created_at AS createdAt,i.revoked_at AS revokedAt,COALESCE(NULLIF(u.display_name,''),NULLIF(u.first_name,''),'Membre') AS createdByName,CASE WHEN i.revoked_at IS NOT NULL THEN 'revoked' WHEN i.expires_at<=? THEN 'expired' WHEN i.uses>=i.max_uses THEN 'exhausted' ELSE 'active' END AS status FROM organization_invites i LEFT JOIN users u ON u.id=i.created_by WHERE i.organization_id=? ORDER BY i.created_at DESC LIMIT 100").bind(new Date().toISOString(),membership.id).all();
    return response({invites:rows.results||[]});
  }
  if(path.startsWith("/api/organization/invites/") && request.method==="DELETE") {
    if(!membership||!["owner","admin"].includes(membership.role))return response({error:"Seuls le responsable et les administrateurs peuvent révoquer une invitation."},403);
    const id=path.split("/").pop();
    const invite=await env.DB.prepare("SELECT id,revoked_at AS revokedAt FROM organization_invites WHERE id=? AND organization_id=?").bind(id,membership.id).first();
    if(!invite)return response({error:"Invitation introuvable."},404);
    if(invite.revokedAt)return response({error:"Cette invitation est déjà révoquée."},409);
    const now=new Date().toISOString();
    await env.DB.prepare("UPDATE organization_invites SET revoked_at=? WHERE id=? AND organization_id=? AND revoked_at IS NULL").bind(now,id,membership.id).run();
    await logOrganizationActivity(env,membership.id,user.id,"invite_revoked","invite",id,"Invitation révoquée");
    return response({ok:true});
  }
  if(path==="/api/organization/invite" && request.method==="POST") {
    if(!membership||!["owner","admin"].includes(membership.role))return response({error:"Seuls le responsable et les administrateurs peuvent créer une invitation."},403);
    const token=randomToken(24),now=new Date(),expires=new Date(now.getTime()+7*86400000).toISOString();
    await env.DB.prepare("INSERT INTO organization_invites (id,organization_id,token_hash,created_by,expires_at,max_uses,uses,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),membership.id,await sha256(token),user.id,expires,25,0,now.toISOString()).run();
    await logOrganizationActivity(env,membership.id,user.id,"invite_created","invite","", "Invitation créée · valable 7 jours");
    return response({ok:true,inviteCode:token,expiresAt:expires,maxUses:25});
  }
  if(path==="/api/organization/join" && request.method==="POST") {
    if(membership)return response({error:"Ce compte appartient déjà à une entreprise."},409);
    const body=await request.json(),token=String(body.inviteCode||"").trim();
    if(token.length<20||token.length>100)return response({error:"Code d’invitation invalide."},400);
    const invite=await env.DB.prepare("SELECT id,organization_id AS organizationId,expires_at AS expiresAt,max_uses AS maxUses,uses FROM organization_invites WHERE token_hash=? AND revoked_at IS NULL").bind(await sha256(token)).first();
    if(!invite||invite.expiresAt<=new Date().toISOString()||invite.uses>=invite.maxUses)return response({error:"Invitation expirée ou invalide."},400);
    const now=new Date().toISOString();
    const joinResults=await env.DB.batch([
      env.DB.prepare("UPDATE organization_invites SET uses=uses+1 WHERE id=? AND uses<max_uses AND expires_at>? AND revoked_at IS NULL").bind(invite.id,now),
      env.DB.prepare("INSERT INTO organization_members (organization_id,user_id,role,joined_at) SELECT ?,?,?,? WHERE changes()=1 AND EXISTS (SELECT 1 FROM organization_invites WHERE id=? AND uses<=max_uses AND expires_at>? AND revoked_at IS NULL)").bind(invite.organizationId,user.id,"member",now,invite.id,now)
    ]);
    if(!joinResults[1]?.meta?.changes)return response({error:"Invitation expirée ou déjà utilisée au maximum."},400);
    const org=await env.DB.prepare("SELECT id,name FROM organizations WHERE id=?").bind(invite.organizationId).first();
    await logOrganizationActivity(env,invite.organizationId,user.id,"member_joined","member",user.id,"Nouveau membre rejoint l’espace");
    return response({ok:true,organization:{...org,role:"member"}});
  }
  if(path==="/api/organization/projects" && request.method==="POST") {
    if(!membership)return response({error:"Accès refusé."},403);
    const body=await request.json(),name=String(body.name||"").trim(),description=String(body.description||"").trim();
    if(name.length<2||name.length>100||description.length>500)return response({error:"Nom ou description invalide."},400);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO shared_projects (id,organization_id,name,description,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").bind(id,membership.id,name,description,user.id,now,now).run();
    await logOrganizationActivity(env,membership.id,user.id,"project_created","project",id,"Projet créé : "+name);
    return response({ok:true,id},201);
  }
  if(path==="/api/organization/documents" && request.method==="POST") {
    if(!membership)return response({error:"Accès refusé."},403);
    const body=await request.json(),projectId=String(body.projectId||""),title=String(body.title||"").trim(),content=String(body.body||"");
    if(!projectId||title.length<2||title.length>120||!content.trim()||content.length>200000)return response({error:"Document invalide."},400);
    const project=await env.DB.prepare("SELECT id FROM shared_projects WHERE id=? AND organization_id=?").bind(projectId,membership.id).first();
    if(!project)return response({error:"Projet partagé introuvable."},404);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO shared_documents (id,organization_id,shared_project_id,user_id,title,body,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)").bind(id,membership.id,projectId,user.id,title,content,now,now).run();
    await env.DB.prepare("UPDATE shared_projects SET updated_at=? WHERE id=? AND organization_id=?").bind(now,projectId,membership.id).run();
    await logOrganizationActivity(env,membership.id,user.id,"document_shared","document",id,"Document partagé : "+title);
    return response({ok:true,id},201);
  }
  if(path.startsWith("/api/organization/projects/") && request.method==="DELETE") {
    if(!membership)return response({error:"Accès refusé."},403);
    if(!["owner","admin","moderator"].includes(membership.role))return response({error:"Tu ne peux pas supprimer ce projet partagé."},403);
    const id=path.split("/").pop();
    await env.DB.prepare("DELETE FROM shared_documents WHERE shared_project_id=? AND organization_id=?").bind(id,membership.id).run();
    const result=await env.DB.prepare("DELETE FROM shared_projects WHERE id=? AND organization_id=?").bind(id,membership.id).run();
    if(!result.meta?.changes)return response({error:"Projet introuvable."},404);
    await logOrganizationActivity(env,membership.id,user.id,"project_deleted","project",id,"Projet partagé supprimé");
    return response({ok:true});
  }
  if(path==="/api/organization/posts" && request.method==="POST") {
    if(!membership)return response({error:"Rejoins une entreprise pour publier dans l’espace commun."},403);
    const body=await request.json(),title=String(body.title||"").trim(),content=String(body.body||"");
    if(title.length<2||title.length>120||!content.trim()||content.length>50000)return response({error:"Le titre ou le contenu est invalide (50 000 caractères maximum)."},400);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO shared_posts (id,organization_id,user_id,title,body,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").bind(id,membership.id,user.id,title,content,now,now).run();
    await logOrganizationActivity(env,membership.id,user.id,"post_created","post",id,"Publication créée : "+title);
    return response({ok:true,id},201);
  }
  if(path==="/api/organization/comments" && request.method==="POST") {
    if(!membership)return response({error:"Accès refusé."},403);
    const body=await request.json(),postId=String(body.postId||""),content=String(body.body||"").trim();
    if(!postId||!content||content.length>3000)return response({error:"Commentaire invalide (3 000 caractères maximum)."},400);
    const post=await env.DB.prepare("SELECT id FROM shared_posts WHERE id=? AND organization_id=?").bind(postId,membership.id).first();
    if(!post)return response({error:"Publication introuvable."},404);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO shared_comments (id,post_id,organization_id,user_id,body,created_at) VALUES (?,?,?,?,?,?)").bind(id,postId,membership.id,user.id,content,now).run();
    await logOrganizationActivity(env,membership.id,user.id,"comment_created","post",postId,"Commentaire ajouté");
    return response({ok:true,id},201);
  }
  if(path.startsWith("/api/organization/posts/") && request.method==="DELETE") {
    if(!membership)return response({error:"Accès refusé."},403);
    const id=path.split("/").pop();
    const post=await env.DB.prepare("SELECT user_id AS userId FROM shared_posts WHERE id=? AND organization_id=?").bind(id,membership.id).first();
    if(!post)return response({error:"Publication introuvable."},404);
    if(post.userId!==user.id&&!["owner","admin","moderator"].includes(membership.role))return response({error:"Tu ne peux supprimer que tes propres publications."},403);
    await env.DB.prepare("DELETE FROM shared_posts WHERE id=? AND organization_id=?").bind(id,membership.id).run();
    await logOrganizationActivity(env,membership.id,user.id,"post_deleted","post",id,"Publication supprimée");
    return response({ok:true});
  }
  return null;
}

async function workspaceRoute(request,env,path) {
 const user=await currentUser(request,env); if(!user)return response({error:"Connexion requise."},401);
 if(path==="/api/workspace"&&request.method==="GET"){
  await env.DB.prepare("INSERT OR IGNORE INTO workspace_state (user_id,revision,updated_at,sync_token) VALUES (?,0,?,'')").bind(user.id,new Date().toISOString()).run();
  const [p,d,state,deleted]=await Promise.all([
   env.DB.prepare("SELECT id,name,description,created_at AS createdAt,updated_at AS updatedAt FROM projects WHERE user_id=? ORDER BY updated_at DESC").bind(user.id).all(),
   env.DB.prepare("SELECT id,project_id AS projectId,title,body,history_json AS historyJson,created_at AS createdAt,updated_at AS updatedAt FROM documents WHERE user_id=? ORDER BY updated_at DESC").bind(user.id).all(),
   env.DB.prepare("SELECT revision FROM workspace_state WHERE user_id=?").bind(user.id).first(),
   env.DB.prepare("SELECT item_type AS itemType,item_id AS itemId,deleted_at AS deletedAt FROM workspace_deletions WHERE user_id=?").bind(user.id).all()
  ]);
  return response({projects:p.results||[],documents:d.results||[],deletions:deleted.results||[],revision:state?.revision||0});
 }
 if(path==="/api/workspace/sync"&&request.method==="PUT"){
  const raw=await request.text();if(raw.length>2500000)return response({error:"Espace trop volumineux."},413);
  let body;try{body=JSON.parse(raw);}catch{return response({error:"Données invalides."},400);}
  if(!Array.isArray(body.projects)||!Array.isArray(body.documents)||!Array.isArray(body.deletions)||body.projects.length>500||body.documents.length>5000||body.deletions.length>5500)return response({error:"Structure de sauvegarde invalide."},400);
  const projectIds=new Set();
  for(const p of body.projects){if(!p||typeof p.id!=="string"||p.id.length>100||typeof p.name!=="string"||p.name.length>120||typeof(p.description||"")!=="string"||(p.description||"").length>500)return response({error:"Projet invalide."},400);projectIds.add(p.id);}
  for(const d of body.documents){if(!d||typeof d.id!=="string"||d.id.length>100||typeof d.title!=="string"||d.title.length>120||typeof d.body!=="string"||d.body.length>2000000||(d.projectId&&!projectIds.has(d.projectId))||(d.history!==undefined&&(!Array.isArray(d.history)||d.history.length>20)))return response({error:"Document invalide."},400);}
  const seen=new Set();for(const x of body.deletions){if(!x||!["project","document"].includes(x.itemType)||typeof x.itemId!=="string"||!x.itemId||x.itemId.length>100)return response({error:"Marqueur invalide."},400);const k=x.itemType+":"+x.itemId;if(seen.has(k))return response({error:"Marqueur en double."},400);seen.add(k);}
  if(!Number.isInteger(body.baseRevision)||body.baseRevision<0)return response({error:"Version de synchronisation absente."},400);
  const now=new Date().toISOString(),syncToken=crypto.randomUUID();await env.DB.prepare("INSERT OR IGNORE INTO workspace_state (user_id,revision,updated_at,sync_token) VALUES (?,0,?,'')").bind(user.id,now).run();
  const next=body.baseRevision+1,statements=[env.DB.prepare("UPDATE workspace_state SET revision=revision+1,updated_at=?,sync_token=? WHERE user_id=? AND revision=?").bind(now,syncToken,user.id,body.baseRevision)];
  for(const x of body.deletions){
   statements.push(env.DB.prepare("INSERT OR IGNORE INTO workspace_deletions (user_id,item_type,item_id,deleted_at,revision) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?)").bind(user.id,x.itemType,x.itemId,x.deletedAt||now,next,user.id,next,syncToken));
   if(x.itemType==="document")statements.push(env.DB.prepare("DELETE FROM documents WHERE id=? AND user_id=? AND EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?)").bind(x.itemId,user.id,user.id,next,syncToken));
   else statements.push(env.DB.prepare("UPDATE documents SET project_id=NULL WHERE user_id=? AND project_id=? AND EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?)").bind(user.id,x.itemId,user.id,next,syncToken),env.DB.prepare("DELETE FROM projects WHERE id=? AND user_id=? AND EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?)").bind(x.itemId,user.id,user.id,next,syncToken));
  }
  for(const p of body.projects)statements.push(env.DB.prepare("INSERT INTO projects (id,user_id,name,description,created_at,updated_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?) AND NOT EXISTS (SELECT 1 FROM workspace_deletions WHERE user_id=? AND item_type='project' AND item_id=?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,updated_at=excluded.updated_at WHERE projects.user_id=excluded.user_id").bind(p.id,user.id,p.name,p.description||"",p.createdAt||now,p.updatedAt||now,user.id,next,syncToken,user.id,p.id));
  for(const d of body.documents)statements.push(env.DB.prepare("INSERT INTO documents (id,user_id,project_id,title,body,history_json,created_at,updated_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?) AND NOT EXISTS (SELECT 1 FROM workspace_deletions WHERE user_id=? AND item_type='document' AND item_id=?) ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id,title=excluded.title,body=excluded.body,history_json=excluded.history_json,updated_at=excluded.updated_at WHERE documents.user_id=excluded.user_id").bind(d.id,user.id,d.projectId||null,d.title,d.body,JSON.stringify(d.history||[]),d.createdAt||now,d.updatedAt||now,user.id,next,syncToken,user.id,d.id));
  if(statements.length>1000)return response({error:"Trop d’éléments pour une synchronisation unique."},413);
  const results=await env.DB.batch(statements);if(!results[0]?.meta?.changes)return response({error:"Cet espace a été modifié depuis votre dernière synchronisation. Rechargez la page."},409);
  return response({ok:true,revision:next,projects:body.projects.length,documents:body.documents.length,deletions:body.deletions.length,syncedAt:now});
 }
 return null;
}

export default {
  async fetch(request,env) {
    const origin=request.headers.get("Origin");
    if(request.method==="OPTIONS")return origin===ORIGIN?new Response(null,{status:204,headers:cors}):new Response(null,{status:403});
    if(origin!==ORIGIN)return json({error:"Origine non autorisée."},403);
    const url=new URL(request.url),path=url.pathname;
    try {
      const auth=await authRoute(request,env,path,url);if(auth)return auth;
      if(path.startsWith("/api/workspace")){const result=await workspaceRoute(request,env,path);if(result)return result;}
      if(path.startsWith("/api/organization")){const result=await organizationRoute(request,env,path);if(result)return result;}
      if(path==="/api/missions" || path.startsWith("/api/missions/")) {
        const user=await currentUser(request,env);
        if(!user)return response({error:"Connexion requise pour créer et consulter des missions."},401);
        if(request.method!=="GET" && request.method!=="POST")return response({error:"Méthode non autorisée."},405);
        if(request.method==="POST") {
          const allowed=await env.CHAT_LIMITER.limit({key:user.id});
          if(!allowed.success)return response({error:"Tu as atteint la limite temporaire de missions. Réessaie dans une minute."},429);
        }
        if(path==="/api/missions" && request.method==="GET") {
          return response({missions:await listMissions(env,user.id)});
        }
        if(path.startsWith("/api/missions/") && path.endsWith("/resume") && request.method==="POST") {
          const missionId=path.slice("/api/missions/".length,-"/resume".length);
          if(!missionId || missionId.includes("/"))return response({error:"Mission introuvable."},404);
          const result=await resumeMission(env,user.id,missionId);
          if(!result.ok)return response({error:result.error.message,code:result.error.code},result.status);
          return response({mission:result.mission,replayed:false},result.status);
        }
        if(path==="/api/missions/research" && request.method==="POST") {
          const raw=await request.text();
          if(raw.length>8000)return response({error:"Demande trop volumineuse."},413);
          let body;try{body=JSON.parse(raw);}catch{return response({error:"Corps JSON invalide."},400);}
          if(!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).length!==1 || !body.research) {
            return response({error:"Envoie uniquement un objet research versionné."},400);
          }
          const suppliedKey=request.headers.get("Idempotency-Key");
          if(suppliedKey && (suppliedKey.length>128 || !/^[A-Za-z0-9._:-]+$/.test(suppliedKey)))return response({error:"Clé d’idempotence invalide."},400);
          const idempotencyKey=suppliedKey||crypto.randomUUID();
          const result=await createResearchMission(env,user.id,body.research,idempotencyKey);
          if(!result.ok)return response({error:result.error.message,code:result.error.code},result.status);
          return response({mission:result.mission,replayed:!!result.replayed},result.status);
        }
        if(path==="/api/missions" && request.method==="POST") {
          const raw=await request.text();
          if(raw.length>8000)return response({error:"Demande trop volumineuse."},413);
          let body;try{body=JSON.parse(raw);}catch{return response({error:"Corps JSON invalide."},400);}
          if(!body || typeof body!=="object" || Array.isArray(body))return response({error:"Le corps doit être un objet JSON."},400);
          const suppliedKey=request.headers.get("Idempotency-Key");
          if(suppliedKey && (suppliedKey.length>128 || !/^[A-Za-z0-9._:-]+$/.test(suppliedKey)))return response({error:"Clé d’idempotence invalide."},400);
          const idempotencyKey=suppliedKey||crypto.randomUUID();
          let result;
          if(Object.hasOwn(body,"task")) {
            if(Object.hasOwn(body,"title") || Object.hasOwn(body,"input") || typeof body.task!=="string") {
              return response({error:"Pour une mission en langage naturel, envoie uniquement le champ task."},400);
            }
            const provider=createCloudflareAiProvider(env);
            result=await createMissionFromTask(env,user.id,body.task,idempotencyKey,provider);
          } else {
            result=await createMission(env,user.id,body,idempotencyKey);
          }
          if(!result.ok)return response({error:result.error.message,code:result.error.code},result.status);
          return response({mission:result.mission,replayed:!!result.replayed},result.status);
        }
        if(request.method==="GET") {
          const missionId=path.slice("/api/missions/".length);
          if(!missionId || missionId.includes("/"))return response({error:"Mission introuvable."},404);
          const mission=await getMission(env,user.id,missionId);
          return mission?response({mission}):response({error:"Mission introuvable."},404);
        }
        return response({error:"Route introuvable."},404);
      }
      if(path==="/api/chat" && request.method==="POST") {
        const user=await currentUser(request,env);
        if(!user)return response({error:"Connecte-toi pour utiliser l’assistant OpenGuide."},401);
        const allowed=await env.CHAT_LIMITER.limit({key:user.id});
        if(!allowed.success)return response({error:"Tu as atteint la limite temporaire de messages. Réessaie dans une minute."},429);
        if(Number(request.headers.get("Content-Length")||0)>16000)return response({error:"Demande trop volumineuse."},413);
        const body=await request.json();
        if(!Array.isArray(body.messages)||body.messages.length<1||body.messages.length>12)return response({error:"Historique invalide."},400);
        const messages=body.messages.map(m=>{if(!m||!["user","assistant"].includes(m.role)||typeof m.content!=="string"||!m.content.trim()||m.content.length>4000)throw new Error("Message invalide");return {role:m.role,content:m.content.trim()};});
        messages.unshift({role:"system",content:"Tu es OpenGuide, un assistant numérique utile, clair, respectueux et accessible. Réponds dans la langue de l'utilisateur, avec des explications structurées et honnêtes. N'invente pas de faits. Si tu ne sais pas, dis-le. Tu n'as pas accès au web ni aux comptes de l'utilisateur."});
        const result=await env.AI.run(MODEL,{messages,max_tokens:700,temperature:0.6});
        const answer=result?.response??result?.choices?.[0]?.message?.content;
        if(typeof answer!=="string"||!answer.trim())throw new Error("Réponse IA vide");
        return response({answer,model:MODEL});
      }
      return response({error:"Route introuvable."},404);
    } catch(error) {
      console.error("OpenGuide API error",error?.stack||error); return response({error:"Impossible de traiter la demande pour le moment."},500);
    }
  }
};