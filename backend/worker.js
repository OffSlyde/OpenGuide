import { createMission, createMissionFromTask, createTextAnalysisMission, getMission, listMissions } from "./core/mission-service.mjs";
import { listRegisteredTools } from "./core/mission-engine.mjs";
import { classifyToolApproval } from "./core/mission-approval.mjs";
import { decideMissionApproval, listPendingMissionApprovals } from "./core/mission-approval-store.mjs";
import { resumeMission } from "./core/mission-recovery.mjs";
import { createResearchMission } from "./core/research-mission.mjs";
import { createConfiguredTextProvider } from "./core/providers.mjs";
import { createD1SnapshotRepository } from "./core/ergavo-snapshot-d1.mjs";
import { handleSnapshotApi } from "./core/ergavo-snapshot-api.mjs";
import { composeCorrespondenceDraft } from "./skills/secretariat/correspondence.mjs";

const ORIGIN = "https://openguide.7dwmf9z454.workers.dev";
const SESSION_DAYS = 30;
const encoder = new TextEncoder();
const json = (data, status=200, headers={}) => Response.json(data,{status,headers});
function getAllowedOrigin(env, requestOrigin) {
  try {
    const requestUrl = new URL(requestOrigin);
    const isIsolatedPreview = requestUrl.protocol === "https:"
      && /^(?:[a-f0-9-]+-)?ergavo-preview\.7dwmf9z454\.workers\.dev$/i.test(requestUrl.hostname);
    if (isIsolatedPreview) return requestUrl.origin;
  } catch {}
  const candidate = typeof env.ALLOWED_ORIGIN === "string" && env.ALLOWED_ORIGIN.trim()
    ? env.ALLOWED_ORIGIN.trim()
    : ORIGIN;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "https:" && parsed.origin === candidate ? candidate : ORIGIN;
  } catch {
    return ORIGIN;
  }
}
function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key",
    "Vary": "Origin"
  };
}
function response(request,data,status=200,extra={}) {
  const origin = request.headers.get("Origin") || new URL(request.url).origin;
  return json(data,status,{...corsHeaders(origin),...extra});
}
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
  const row=await env.DB.prepare("SELECT users.id, users.email, users.created_at, users.first_name AS firstName, users.last_name AS lastName, users.display_name AS displayName, users.profession, users.bio FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>?").bind(hash,new Date().toISOString()).first();
  return row||null;
}
async function createSession(userId,env) {
  const token=randomToken();
  const now=new Date();
  const expires=new Date(now.getTime()+SESSION_DAYS*86400000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),userId,await sha256(token),expires,now.toISOString()).run();
  return token;
}
async function authRoute(request,env,path) {
  if((path==="/api/auth/register" || path==="/api/auth/login") && request.method==="POST") {
    const ip=request.headers.get("CF-Connecting-IP")||"unknown";
    const allowed=await env.AUTH_LIMITER.limit({key:ip+":"+path});
    if(!allowed.success)return response(request,{error:"Trop de tentatives. Attends une minute avant de réessayer."},429);
  }
  if(path==="/api/auth/register" && request.method==="POST") {
    const body=await request.json();
    const email=String(body.email||"").trim().toLowerCase();
    const password=String(body.password||"");
    const firstName=String(body.firstName||"").trim(),lastName=String(body.lastName||"").trim(),displayName=String(body.displayName||"").trim(),profession=String(body.profession||"").trim();
    if(firstName.length<1||firstName.length>60||lastName.length<1||lastName.length>60)return response(request,{error:"Indique ton prénom et ton nom (60 caractères maximum chacun)."},400);
    if(displayName.length<2||displayName.length>60||profession.length>100)return response(request,{error:"Nom public ou profession invalide."},400);
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return response(request,{error:"Adresse e-mail invalide."},400);
    if(password.length<8||password.length>128||!/[\p{Lu}]/u.test(password)||!/[\p{Ll}]/u.test(password)||!/[\p{N}]/u.test(password)||!/[\p{P}\p{S}]/u.test(password))return response(request,{error:"Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial."},400);
    const exists=await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
    if(exists)return response(request,{error:"Un compte existe déjà avec cette adresse."},409);
    const id=crypto.randomUUID(), salt=randomToken(16), hash=await passwordHash(password,salt);
    await env.DB.prepare("INSERT INTO users (id,email,password_hash,created_at,first_name,last_name,display_name,profession) VALUES (?,?,?,?,?,?,?,?)").bind(id,email,salt+":"+hash,new Date().toISOString(),firstName,lastName,displayName,profession).run();
    const token=await createSession(id,env);
    return response(request,{user:{id,email,firstName,lastName,displayName,profession,bio:"",avatarData:""}},201,{"Set-Cookie":cookie("og_session",token,SESSION_DAYS*86400)});
  }
  if(path==="/api/auth/login" && request.method==="POST") {
    const body=await request.json();
    const email=String(body.email||"").trim().toLowerCase(), password=String(body.password||"");
    const user=await env.DB.prepare("SELECT id,email,password_hash FROM users WHERE email=?").bind(email).first();
    if(!user)return response(request,{error:"Adresse e-mail ou mot de passe incorrect."},401);
    const [salt,stored]=user.password_hash.split(":");
    const actual=await passwordHash(password,salt);
    if(actual!==stored)return response(request,{error:"Adresse e-mail ou mot de passe incorrect."},401);
    const token=await createSession(user.id,env);
    return response(request,{user:{id:user.id,email:user.email}},200,{"Set-Cookie":cookie("og_session",token,SESSION_DAYS*86400)});
  }
  if(path==="/api/auth/logout" && request.method==="POST") {
    const token=(request.headers.get("Cookie")||"").split(";").map(v=>v.trim()).find(v=>v.startsWith("og_session="))?.slice(11);
    if(token)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha256(token)).run();
    return response(request,{ok:true},200,{"Set-Cookie":cookie("og_session","",0)});
  }
  if(path==="/api/auth/me" && request.method==="GET") {
    const user=await currentUser(request,env);
    return user?response(request,{user}):response(request,{user:null},401);
  }
  if(path==="/api/profile" && request.method==="GET") {
    const user=await currentUser(request,env);
    if(!user)return response(request,{error:"Connexion requise."},401);
    const profile=await env.DB.prepare("SELECT id,email,first_name AS firstName,last_name AS lastName,display_name AS displayName,profession,bio,avatar_data AS avatarData FROM users WHERE id=?").bind(user.id).first();
    return response(request,{profile});
  }
  if(path==="/api/profile" && request.method==="PUT") {
    const user=await currentUser(request,env);
    if(!user)return response(request,{error:"Connexion requise."},401);
    const body=await request.json();
    const firstName=String(body.firstName||"").trim(),lastName=String(body.lastName||"").trim();
    const displayName=String(body.displayName||"").trim(),profession=String(body.profession||"").trim(),bio=String(body.bio||"").trim();
    const avatarData=String(body.avatarData||"");
    if(firstName.length<1||firstName.length>60||lastName.length<1||lastName.length>60)return response(request,{error:"Prénom et nom obligatoires (60 caractères maximum)."},400);
    if(displayName.length<2||displayName.length>60||profession.length>100||bio.length>500)return response(request,{error:"Nom public, profession ou présentation trop longue."},400);
    if(avatarData && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(avatarData)||avatarData.length>260000))return response(request,{error:"Photo invalide. Choisis une image de moins de 180 Ko après compression."},400);
    await env.DB.prepare("UPDATE users SET first_name=?,last_name=?,display_name=?,profession=?,bio=?,avatar_data=? WHERE id=?").bind(firstName,lastName,displayName,profession,bio,avatarData,user.id).run();
    const profile=await env.DB.prepare("SELECT id,email,first_name AS firstName,last_name AS lastName,display_name AS displayName,profession,bio,avatar_data AS avatarData FROM users WHERE id=?").bind(user.id).first();
    return response(request,{ok:true,profile});
  }
  return null;
}

async function logOrganizationActivity(env,organizationId,actorId,action,targetType="",targetId="",details="") {
  await env.DB.prepare("INSERT INTO organization_activity (id,organization_id,actor_user_id,action,target_type,target_id,details,created_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(),organizationId,actorId,action,targetType,targetId,String(details).slice(0,240),new Date().toISOString()).run();
}

async function organizationRoute(request,env,path) {
  const user=await currentUser(request,env);
  if(!user)return response(request,{error:"Connexion requise."},401);
  const membership=await env.DB.prepare("SELECT o.id,o.name,o.owner_user_id AS ownerUserId,m.role FROM organization_members m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=?").bind(user.id).first();
  if(path==="/api/organization" && request.method==="GET") {
    if(!membership)return response(request,{organization:null,members:[],posts:[]});
    const [members,posts,comments,sharedProjects,sharedDocuments]=await Promise.all([
      env.DB.prepare("SELECT u.id,u.display_name AS displayName,u.first_name AS firstName,u.last_name AS lastName,u.profession,u.avatar_data AS avatarData,m.role,m.joined_at AS joinedAt FROM organization_members m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? ORDER BY m.joined_at").bind(membership.id).all(),
      env.DB.prepare("SELECT p.id,p.title,p.body,p.created_at AS createdAt,p.updated_at AS updatedAt,COALESCE(NULLIF(u.display_name,''),NULLIF(u.first_name,''),'Membre') AS authorName,u.profession AS authorProfession,u.avatar_data AS authorAvatar,p.user_id AS userId FROM shared_posts p JOIN users u ON u.id=p.user_id WHERE p.organization_id=? ORDER BY p.created_at DESC LIMIT 100").bind(membership.id).all(),
      env.DB.prepare("SELECT c.id,c.post_id AS postId,c.body,c.created_at AS createdAt,COALESCE(NULLIF(u.display_name,''),NULLIF(u.first_name,''),'Membre') AS authorName,u.avatar_data AS authorAvatar,c.user_id AS userId FROM shared_comments c JOIN users u ON u.id=c.user_id WHERE c.organization_id=? ORDER BY c.created_at ASC").bind(membership.id).all(),
      env.DB.prepare("SELECT id,name,description,created_at AS createdAt,updated_at AS updatedAt FROM shared_projects WHERE organization_id=? ORDER BY updated_at DESC").bind(membership.id).all(),
      env.DB.prepare("SELECT d.id,d.shared_project_id AS projectId,d.title,d.body,d.created_at AS createdAt,d.updated_at AS updatedAt,COALESCE(NULLIF(u.display_name,''),NULLIF(u.first_name,''),'Membre') AS authorName,u.avatar_data AS authorAvatar,d.user_id AS userId FROM shared_documents d JOIN users u ON u.id=d.user_id WHERE d.organization_id=? ORDER BY d.updated_at DESC LIMIT 500").bind(membership.id).all()
    ]);
    const commentsByPost={};for(const comment of comments.results||[]){(commentsByPost[comment.postId] ||= []).push(comment);}
    return response(request,{organization:membership,members:members.results||[],posts:(posts.results||[]).map(post=>({...post,comments:commentsByPost[post.id]||[]})),sharedProjects:sharedProjects.results||[],sharedDocuments:sharedDocuments.results||[]});
  }
  if(path==="/api/organization/activity" && request.method==="GET") {
    if(!membership)return response(request,{activities:[]});
    const rows=await env.DB.prepare("SELECT a.id,a.action,a.target_type AS targetType,a.target_id AS targetId,a.details,a.created_at AS createdAt,COALESCE(NULLIF(u.display_name,''),NULLIF(u.first_name,''),'Ancien membre') AS actorName,u.avatar_data AS actorAvatar FROM organization_activity a LEFT JOIN users u ON u.id=a.actor_user_id WHERE a.organization_id=? ORDER BY a.created_at DESC LIMIT 100").bind(membership.id).all();
    return response(request,{activities:rows.results||[]});
  }
  if(path==="/api/organization/create" && request.method==="POST") {
    if(membership)return response(request,{error:"Ce compte appartient déjà à une entreprise."},409);
    const body=await request.json();const name=String(body.name||"").trim();
    if(name.length<2||name.length>80)return response(request,{error:"Le nom de l’entreprise doit contenir entre 2 et 80 caractères."},400);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO organizations (id,name,owner_user_id,created_at) VALUES (?,?,?,?)").bind(id,name,user.id,now),
      env.DB.prepare("INSERT INTO organization_members (organization_id,user_id,role,joined_at) VALUES (?,?,?,?)").bind(id,user.id,"owner",now)
    ]);
    return response(request,{ok:true,organization:{id,name,role:"owner"}},201);
  }
  if(path==="/api/organization" && request.method==="DELETE") {
    if(!membership||membership.role!=="owner"||membership.ownerUserId!==user.id)return response(request,{error:"Seul le responsable peut supprimer l’espace de l’entreprise."},403);
    const result=await env.DB.prepare("DELETE FROM organizations WHERE id=? AND owner_user_id=?").bind(membership.id,user.id).run();
    if(!result.meta?.changes)return response(request,{error:"Espace introuvable."},404);
    return response(request,{ok:true});
  }
  if(path.startsWith("/api/organization/members/")) {
    const parts=path.split("/").filter(Boolean), targetId=parts[3];
    if(!membership||!targetId||targetId===user.id)return response(request,{error:"Action non autorisée."},403);
    const target=await env.DB.prepare("SELECT role FROM organization_members WHERE organization_id=? AND user_id=?").bind(membership.id,targetId).first();
    if(!target)return response(request,{error:"Membre introuvable dans cet espace."},404);
    if(target.role==="owner")return response(request,{error:"Le responsable ne peut pas être retiré ou rétrogradé."},403);
    if(parts[4]==="role" && request.method==="PUT") {
      if(!["owner","admin"].includes(membership.role))return response(request,{error:"Seuls le responsable et les administrateurs peuvent gérer les rôles."},403);
      const body=await request.json(),role=String(body.role||"");
      if(!["admin","moderator","member"].includes(role))return response(request,{error:"Rôle invalide."},400);
      await env.DB.prepare("UPDATE organization_members SET role=? WHERE organization_id=? AND user_id=? AND role<>'owner'").bind(role,membership.id,targetId).run();
      await logOrganizationActivity(env,membership.id,user.id,"role_changed","member",targetId,"Rôle défini : "+role);
      return response(request,{ok:true,role});
    }
    if(parts.length===4 && request.method==="DELETE") {
      const allowed=membership.role==="owner" || (membership.role==="admin" && ["admin","moderator","member"].includes(target.role)) || (membership.role==="moderator" && target.role==="member");
      if(!allowed)return response(request,{error:"Tu n’as pas les droits pour retirer ce membre."},403);
      await env.DB.prepare("DELETE FROM organization_members WHERE organization_id=? AND user_id=? AND role<>'owner'").bind(membership.id,targetId).run();
      await logOrganizationActivity(env,membership.id,user.id,"member_removed","member",targetId,"Membre retiré de l’espace");
      return response(request,{ok:true});
    }
  }
  if(path==="/api/organization/invites" && request.method==="GET") {
    if(!membership||!["owner","admin"].includes(membership.role))return response(request,{error:"Accès réservé au responsable et aux administrateurs."},403);
    const rows=await env.DB.prepare("SELECT i.id,i.expires_at AS expiresAt,i.max_uses AS maxUses,i.uses,i.created_at AS createdAt,i.revoked_at AS revokedAt,COALESCE(NULLIF(u.display_name,''),NULLIF(u.first_name,''),'Membre') AS createdByName,CASE WHEN i.revoked_at IS NOT NULL THEN 'revoked' WHEN i.expires_at<=? THEN 'expired' WHEN i.uses>=i.max_uses THEN 'exhausted' ELSE 'active' END AS status FROM organization_invites i LEFT JOIN users u ON u.id=i.created_by WHERE i.organization_id=? ORDER BY i.created_at DESC LIMIT 100").bind(new Date().toISOString(),membership.id).all();
    return response(request,{invites:rows.results||[]});
  }
  if(path.startsWith("/api/organization/invites/") && request.method==="DELETE") {
    if(!membership||!["owner","admin"].includes(membership.role))return response(request,{error:"Seuls le responsable et les administrateurs peuvent révoquer une invitation."},403);
    const id=path.split("/").pop();
    const invite=await env.DB.prepare("SELECT id,revoked_at AS revokedAt FROM organization_invites WHERE id=? AND organization_id=?").bind(id,membership.id).first();
    if(!invite)return response(request,{error:"Invitation introuvable."},404);
    if(invite.revokedAt)return response(request,{error:"Cette invitation est déjà révoquée."},409);
    const now=new Date().toISOString();
    await env.DB.prepare("UPDATE organization_invites SET revoked_at=? WHERE id=? AND organization_id=? AND revoked_at IS NULL").bind(now,id,membership.id).run();
    await logOrganizationActivity(env,membership.id,user.id,"invite_revoked","invite",id,"Invitation révoquée");
    return response(request,{ok:true});
  }
  if(path==="/api/organization/invite" && request.method==="POST") {
    if(!membership||!["owner","admin"].includes(membership.role))return response(request,{error:"Seuls le responsable et les administrateurs peuvent créer une invitation."},403);
    const token=randomToken(24),now=new Date(),expires=new Date(now.getTime()+7*86400000).toISOString();
    await env.DB.prepare("INSERT INTO organization_invites (id,organization_id,token_hash,created_by,expires_at,max_uses,uses,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),membership.id,await sha256(token),user.id,expires,25,0,now.toISOString()).run();
    await logOrganizationActivity(env,membership.id,user.id,"invite_created","invite","", "Invitation créée · valable 7 jours");
    return response(request,{ok:true,inviteCode:token,expiresAt:expires,maxUses:25});
  }
  if(path==="/api/organization/join" && request.method==="POST") {
    if(membership)return response(request,{error:"Ce compte appartient déjà à une entreprise."},409);
    const body=await request.json(),token=String(body.inviteCode||"").trim();
    if(token.length<20||token.length>100)return response(request,{error:"Code d’invitation invalide."},400);
    const invite=await env.DB.prepare("SELECT id,organization_id AS organizationId,expires_at AS expiresAt,max_uses AS maxUses,uses FROM organization_invites WHERE token_hash=? AND revoked_at IS NULL").bind(await sha256(token)).first();
    if(!invite||invite.expiresAt<=new Date().toISOString()||invite.uses>=invite.maxUses)return response(request,{error:"Invitation expirée ou invalide."},400);
    const now=new Date().toISOString();
    const joinResults=await env.DB.batch([
      env.DB.prepare("UPDATE organization_invites SET uses=uses+1 WHERE id=? AND uses<max_uses AND expires_at>? AND revoked_at IS NULL").bind(invite.id,now),
      env.DB.prepare("INSERT INTO organization_members (organization_id,user_id,role,joined_at) SELECT ?,?,?,? WHERE changes()=1 AND EXISTS (SELECT 1 FROM organization_invites WHERE id=? AND uses<=max_uses AND expires_at>? AND revoked_at IS NULL)").bind(invite.organizationId,user.id,"member",now,invite.id,now)
    ]);
    if(!joinResults[1]?.meta?.changes)return response(request,{error:"Invitation expirée ou déjà utilisée au maximum."},400);
    const org=await env.DB.prepare("SELECT id,name FROM organizations WHERE id=?").bind(invite.organizationId).first();
    await logOrganizationActivity(env,invite.organizationId,user.id,"member_joined","member",user.id,"Nouveau membre rejoint l’espace");
    return response(request,{ok:true,organization:{...org,role:"member"}});
  }
  if(path==="/api/organization/projects" && request.method==="POST") {
    if(!membership)return response(request,{error:"Accès refusé."},403);
    const body=await request.json(),name=String(body.name||"").trim(),description=String(body.description||"").trim();
    if(name.length<2||name.length>100||description.length>500)return response(request,{error:"Nom ou description invalide."},400);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO shared_projects (id,organization_id,name,description,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").bind(id,membership.id,name,description,user.id,now,now).run();
    await logOrganizationActivity(env,membership.id,user.id,"project_created","project",id,"Projet créé : "+name);
    return response(request,{ok:true,id},201);
  }
  if(path==="/api/organization/documents" && request.method==="POST") {
    if(!membership)return response(request,{error:"Accès refusé."},403);
    const body=await request.json(),projectId=String(body.projectId||""),title=String(body.title||"").trim(),content=String(body.body||"");
    if(!projectId||title.length<2||title.length>120||!content.trim()||content.length>200000)return response(request,{error:"Document invalide."},400);
    const project=await env.DB.prepare("SELECT id FROM shared_projects WHERE id=? AND organization_id=?").bind(projectId,membership.id).first();
    if(!project)return response(request,{error:"Projet partagé introuvable."},404);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO shared_documents (id,organization_id,shared_project_id,user_id,title,body,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)").bind(id,membership.id,projectId,user.id,title,content,now,now).run();
    await env.DB.prepare("UPDATE shared_projects SET updated_at=? WHERE id=? AND organization_id=?").bind(now,projectId,membership.id).run();
    await logOrganizationActivity(env,membership.id,user.id,"document_shared","document",id,"Document partagé : "+title);
    return response(request,{ok:true,id},201);
  }
  if(path.startsWith("/api/organization/projects/") && request.method==="DELETE") {
    if(!membership)return response(request,{error:"Accès refusé."},403);
    if(!["owner","admin","moderator"].includes(membership.role))return response(request,{error:"Tu ne peux pas supprimer ce projet partagé."},403);
    const id=path.split("/").pop();
    await env.DB.prepare("DELETE FROM shared_documents WHERE shared_project_id=? AND organization_id=?").bind(id,membership.id).run();
    const result=await env.DB.prepare("DELETE FROM shared_projects WHERE id=? AND organization_id=?").bind(id,membership.id).run();
    if(!result.meta?.changes)return response(request,{error:"Projet introuvable."},404);
    await logOrganizationActivity(env,membership.id,user.id,"project_deleted","project",id,"Projet partagé supprimé");
    return response(request,{ok:true});
  }
  if(path==="/api/organization/posts" && request.method==="POST") {
    if(!membership)return response(request,{error:"Rejoins une entreprise pour publier dans l’espace commun."},403);
    const body=await request.json(),title=String(body.title||"").trim(),content=String(body.body||"");
    if(title.length<2||title.length>120||!content.trim()||content.length>50000)return response(request,{error:"Le titre ou le contenu est invalide (50 000 caractères maximum)."},400);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO shared_posts (id,organization_id,user_id,title,body,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").bind(id,membership.id,user.id,title,content,now,now).run();
    await logOrganizationActivity(env,membership.id,user.id,"post_created","post",id,"Publication créée : "+title);
    return response(request,{ok:true,id},201);
  }
  if(path==="/api/organization/comments" && request.method==="POST") {
    if(!membership)return response(request,{error:"Accès refusé."},403);
    const body=await request.json(),postId=String(body.postId||""),content=String(body.body||"").trim();
    if(!postId||!content||content.length>3000)return response(request,{error:"Commentaire invalide (3 000 caractères maximum)."},400);
    const post=await env.DB.prepare("SELECT id FROM shared_posts WHERE id=? AND organization_id=?").bind(postId,membership.id).first();
    if(!post)return response(request,{error:"Publication introuvable."},404);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO shared_comments (id,post_id,organization_id,user_id,body,created_at) VALUES (?,?,?,?,?,?)").bind(id,postId,membership.id,user.id,content,now).run();
    await logOrganizationActivity(env,membership.id,user.id,"comment_created","post",postId,"Commentaire ajouté");
    return response(request,{ok:true,id},201);
  }
  if(path.startsWith("/api/organization/posts/") && request.method==="DELETE") {
    if(!membership)return response(request,{error:"Accès refusé."},403);
    const id=path.split("/").pop();
    const post=await env.DB.prepare("SELECT user_id AS userId FROM shared_posts WHERE id=? AND organization_id=?").bind(id,membership.id).first();
    if(!post)return response(request,{error:"Publication introuvable."},404);
    if(post.userId!==user.id&&!["owner","admin","moderator"].includes(membership.role))return response(request,{error:"Tu ne peux supprimer que tes propres publications."},403);
    await env.DB.prepare("DELETE FROM shared_posts WHERE id=? AND organization_id=?").bind(id,membership.id).run();
    await logOrganizationActivity(env,membership.id,user.id,"post_deleted","post",id,"Publication supprimée");
    return response(request,{ok:true});
  }
  return null;
}

async function workspaceRoute(request,env,path) {
 const user=await currentUser(request,env); if(!user)return response(request,{error:"Connexion requise."},401);
 if(path==="/api/workspace"&&request.method==="GET"){
  await env.DB.prepare("INSERT OR IGNORE INTO workspace_state (user_id,revision,updated_at,sync_token) VALUES (?,0,?,'')").bind(user.id,new Date().toISOString()).run();
  const [p,d,state,deleted]=await Promise.all([
   env.DB.prepare("SELECT id,name,description,created_at AS createdAt,updated_at AS updatedAt FROM projects WHERE user_id=? ORDER BY updated_at DESC").bind(user.id).all(),
   env.DB.prepare("SELECT id,project_id AS projectId,title,body,history_json AS historyJson,created_at AS createdAt,updated_at AS updatedAt FROM documents WHERE user_id=? ORDER BY updated_at DESC").bind(user.id).all(),
   env.DB.prepare("SELECT revision FROM workspace_state WHERE user_id=?").bind(user.id).first(),
   env.DB.prepare("SELECT item_type AS itemType,item_id AS itemId,deleted_at AS deletedAt FROM workspace_deletions WHERE user_id=?").bind(user.id).all()
  ]);
  return response(request,{projects:p.results||[],documents:d.results||[],deletions:deleted.results||[],revision:state?.revision||0});
 }
 if(path==="/api/workspace/sync"&&request.method==="PUT"){
  const raw=await request.text();if(raw.length>2500000)return response(request,{error:"Espace trop volumineux."},413);
  let body;try{body=JSON.parse(raw);}catch{return response(request,{error:"Données invalides."},400);}
  if(!Array.isArray(body.projects)||!Array.isArray(body.documents)||!Array.isArray(body.deletions)||body.projects.length>500||body.documents.length>5000||body.deletions.length>5500)return response(request,{error:"Structure de sauvegarde invalide."},400);
  const projectIds=new Set();
  for(const p of body.projects){if(!p||typeof p.id!=="string"||p.id.length>100||typeof p.name!=="string"||p.name.length>120||typeof(p.description||"")!=="string"||(p.description||"").length>500)return response(request,{error:"Projet invalide."},400);projectIds.add(p.id);}
  for(const d of body.documents){if(!d||typeof d.id!=="string"||d.id.length>100||typeof d.title!=="string"||d.title.length>120||typeof d.body!=="string"||d.body.length>2000000||(d.projectId&&!projectIds.has(d.projectId))||(d.history!==undefined&&(!Array.isArray(d.history)||d.history.length>20)))return response(request,{error:"Document invalide."},400);}
  const seen=new Set();for(const x of body.deletions){if(!x||!["project","document"].includes(x.itemType)||typeof x.itemId!=="string"||!x.itemId||x.itemId.length>100)return response(request,{error:"Marqueur invalide."},400);const k=x.itemType+":"+x.itemId;if(seen.has(k))return response(request,{error:"Marqueur en double."},400);seen.add(k);}
  if(!Number.isInteger(body.baseRevision)||body.baseRevision<0)return response(request,{error:"Version de synchronisation absente."},400);
  const now=new Date().toISOString(),syncToken=crypto.randomUUID();await env.DB.prepare("INSERT OR IGNORE INTO workspace_state (user_id,revision,updated_at,sync_token) VALUES (?,0,?,'')").bind(user.id,now).run();
  const next=body.baseRevision+1,statements=[env.DB.prepare("UPDATE workspace_state SET revision=revision+1,updated_at=?,sync_token=? WHERE user_id=? AND revision=?").bind(now,syncToken,user.id,body.baseRevision)];
  for(const x of body.deletions){
   statements.push(env.DB.prepare("INSERT OR IGNORE INTO workspace_deletions (user_id,item_type,item_id,deleted_at,revision) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?)").bind(user.id,x.itemType,x.itemId,x.deletedAt||now,next,user.id,next,syncToken));
   if(x.itemType==="document")statements.push(env.DB.prepare("DELETE FROM documents WHERE id=? AND user_id=? AND EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?)").bind(x.itemId,user.id,user.id,next,syncToken));
   else statements.push(env.DB.prepare("UPDATE documents SET project_id=NULL WHERE user_id=? AND project_id=? AND EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?)").bind(user.id,x.itemId,user.id,next,syncToken),env.DB.prepare("DELETE FROM projects WHERE id=? AND user_id=? AND EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?)").bind(x.itemId,user.id,user.id,next,syncToken));
  }
  for(const p of body.projects)statements.push(env.DB.prepare("INSERT INTO projects (id,user_id,name,description,created_at,updated_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?) AND NOT EXISTS (SELECT 1 FROM workspace_deletions WHERE user_id=? AND item_type='project' AND item_id=?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,updated_at=excluded.updated_at WHERE projects.user_id=excluded.user_id").bind(p.id,user.id,p.name,p.description||"",p.createdAt||now,p.updatedAt||now,user.id,next,syncToken,user.id,p.id));
  for(const d of body.documents)statements.push(env.DB.prepare("INSERT INTO documents (id,user_id,project_id,title,body,history_json,created_at,updated_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace_state WHERE user_id=? AND revision=? AND sync_token=?) AND NOT EXISTS (SELECT 1 FROM workspace_deletions WHERE user_id=? AND item_type='document' AND item_id=?) ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id,title=excluded.title,body=excluded.body,history_json=excluded.history_json,updated_at=excluded.updated_at WHERE documents.user_id=excluded.user_id").bind(d.id,user.id,d.projectId||null,d.title,d.body,JSON.stringify(d.history||[]),d.createdAt||now,d.updatedAt||now,user.id,next,syncToken,user.id,d.id));
  if(statements.length>1000)return response(request,{error:"Trop d’éléments pour une synchronisation unique."},413);
  const results=await env.DB.batch(statements);if(!results[0]?.meta?.changes)return response(request,{error:"Cet espace a été modifié depuis votre dernière synchronisation. Rechargez la page."},409);
  return response(request,{ok:true,revision:next,projects:body.projects.length,documents:body.documents.length,deletions:body.deletions.length,syncedAt:now});
 }
 return null;
}

export default {
  async fetch(request,env) {
    const origin=request.headers.get("Origin");
    const requestOrigin=new URL(request.url).origin;
    const allowedOrigin=getAllowedOrigin(env,requestOrigin);
    const cors=corsHeaders(allowedOrigin);
    if(request.method==="OPTIONS")return origin===allowedOrigin?new Response(null,{status:204,headers:cors}):new Response(null,{status:403});
    if(origin ? origin!==allowedOrigin : requestOrigin!==allowedOrigin)return json({error:"Origine non autorisée."},403);
    const fetchSite=request.headers.get("Sec-Fetch-Site");
    if(!origin && fetchSite && !["same-origin","none"].includes(fetchSite))return json({error:"Origine non autorisée."},403);
    const url=new URL(request.url),path=url.pathname;
    try {
      const auth=await authRoute(request,env,path);if(auth)return auth;
      if(path.startsWith("/api/workspace")){const result=await workspaceRoute(request,env,path);if(result)return result;}
      if(path.startsWith("/api/organization")){const result=await organizationRoute(request,env,path);if(result)return result;}
      if(path==="/api/snapshots" || path.startsWith("/api/snapshots/")) {
        const snapshotResponse=(data,status=200)=>response(request,data,status,{"Cache-Control":"private, no-store, max-age=0"});
        const user=await currentUser(request,env);
        if(!user)return snapshotResponse({error:"Connexion requise pour accéder aux snapshots."},401);
        if(!["GET","POST","DELETE"].includes(request.method))return snapshotResponse({error:"Méthode non autorisée."},405);
        if(request.method==="POST") {
          const allowed=await env.CHAT_LIMITER.limit({key:user.id});
          if(!allowed.success)return snapshotResponse({error:"Tu as atteint la limite temporaire d’imports. Réessaie dans une minute."},429);
        }
        const repository=createD1SnapshotRepository(env.DB,{userId:user.id});
        const result=await handleSnapshotApi(request,{userId:user.id,repository});
        return snapshotResponse(result.body,result.status);
      }
      if(path==="/api/skills/secretariat/correspondence/draft") {
        const user=await currentUser(request,env);
        if(!user)return response(request,{error:"Connexion requise pour préparer une correspondance."},401);
        if(request.method!=="POST")return response(request,{error:"Méthode non autorisée."},405);
        const allowed=await env.CHAT_LIMITER.limit({key:user.id});
        if(!allowed.success)return response(request,{error:"Trop de demandes. Réessaie dans une minute."},429);
        const raw=await request.text();
        if(raw.length>12000)return response(request,{error:"Demande trop volumineuse."},413);
        let body;try{body=JSON.parse(raw);}catch{return response(request,{error:"Corps JSON invalide."},400);}
        if(!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).length!==1 || !body.correspondence || typeof body.correspondence!=="object" || Array.isArray(body.correspondence)) {
          return response(request,{error:"Envoie uniquement un objet correspondence."},400);
        }
        const result=composeCorrespondenceDraft(body.correspondence);
        if(!result.ok)return response(request,{error:"Les informations fournies ne sont pas valides.",code:result.code},400);
        return response(request,{draft:result.draft},200,{"Cache-Control":"private, no-store, max-age=0"});
      }
      if(path==="/api/missions" || path.startsWith("/api/missions/")) {
        const user=await currentUser(request,env);
        if(!user)return response(request,{error:"Connexion requise pour créer et consulter des missions."},401);
        if(path==="/api/missions/approvals/pending" && request.method==="GET") {
          return response(request,{approvals:await listPendingMissionApprovals(env,user.id)});
        }
        const approvalDecisionMatch=path.match(/^\/api\/missions\/([^/]+)\/approvals\/([^/]+)\/decision$/);
        if(approvalDecisionMatch && request.method==="POST") {
          const raw=await request.text();
          if(raw.length>1000)return response(request,{error:"Demande trop volumineuse."},413);
          let body;try{body=JSON.parse(raw);}catch{return response(request,{error:"Corps JSON invalide."},400);}
          if(!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).length!==1 || !["approved","rejected"].includes(body.decision)) {
            return response(request,{error:"Envoie uniquement decision: approved ou rejected."},400);
          }
          const result=await decideMissionApproval(env,user.id,approvalDecisionMatch[1],approvalDecisionMatch[2],body.decision);
          if(!result.ok)return response(request,{error:"La décision n'a pas pu être enregistrée.",code:result.error.code},result.status);
          return response(request,{approval:result.approval},result.status);
        }
        if(path==="/api/missions/capabilities" && request.method==="GET") {
          let modelProviderAvailable=false;
          try { modelProviderAvailable=!!createConfiguredTextProvider(env); } catch {}
          return response(request,{
            capabilities:listRegisteredTools().map(tool => ({ ...tool, approval: classifyToolApproval(tool) })),
            limitations:[
              {id:"live-ai-provider",available:modelProviderAvailable,message:modelProviderAvailable?"Fournisseur IA configuré.":"Le fournisseur IA de cet environnement n’est pas configuré."},
              {id:"live-web-research",available:!!env.RESEARCH_PROVIDER && typeof env.RESEARCH_PROVIDER.search==="function",message:env.RESEARCH_PROVIDER && typeof env.RESEARCH_PROVIDER.search==="function"?"Recherche documentaire configurée.":"La recherche documentaire en ligne n’est pas configurée."}
            ]
          });
        }
        if(request.method!=="GET" && request.method!=="POST")return response(request,{error:"Méthode non autorisée."},405);
        if(request.method==="POST") {
          const allowed=await env.CHAT_LIMITER.limit({key:user.id});
          if(!allowed.success)return response(request,{error:"Tu as atteint la limite temporaire de missions. Réessaie dans une minute."},429);
        }
        if(path==="/api/missions" && request.method==="GET") {
          return response(request,{missions:await listMissions(env,user.id)});
        }
        if(path.startsWith("/api/missions/") && path.endsWith("/resume") && request.method==="POST") {
          const missionId=path.slice("/api/missions/".length,-"/resume".length);
          if(!missionId || missionId.includes("/"))return response(request,{error:"Mission introuvable."},404);
          const result=await resumeMission(env,user.id,missionId);
          if(!result.ok)return response(request,{error:result.error.message,code:result.error.code},result.status);
          return response(request,{mission:result.mission,replayed:false},result.status);
        }
        if(path==="/api/missions/research" && request.method==="POST") {
          const raw=await request.text();
          if(raw.length>8000)return response(request,{error:"Demande trop volumineuse."},413);
          let body;try{body=JSON.parse(raw);}catch{return response(request,{error:"Corps JSON invalide."},400);}
          if(!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).length!==1 || !body.research) {
            return response(request,{error:"Envoie uniquement un objet research versionné."},400);
          }
          const suppliedKey=request.headers.get("Idempotency-Key");
          if(suppliedKey && (suppliedKey.length>128 || !/^[A-Za-z0-9._:-]+$/.test(suppliedKey)))return response(request,{error:"Clé d’idempotence invalide."},400);
          const idempotencyKey=suppliedKey||crypto.randomUUID();
          const researchProvider=env.RESEARCH_PROVIDER;
          if(!researchProvider || typeof researchProvider.search!=="function") {
            return response(request,{error:"La recherche documentaire en ligne n’est pas encore configurée.",code:"RESEARCH_PROVIDER_UNAVAILABLE"},503);
          }
          const result=await createResearchMission(env,user.id,body.research,idempotencyKey,researchProvider);
          if(!result.ok)return response(request,{error:result.error.message,code:result.error.code},result.status);
          return response(request,{mission:result.mission,replayed:!!result.replayed},result.status);
        }
        if(path==="/api/missions" && request.method==="POST") {
          const raw=await request.text();
          if(raw.length>120000)return response(request,{error:"Demande trop volumineuse."},413);
          let body;try{body=JSON.parse(raw);}catch{return response(request,{error:"Corps JSON invalide."},400);}
          if(!body || typeof body!=="object" || Array.isArray(body))return response(request,{error:"Le corps doit être un objet JSON."},400);
          if(!Object.hasOwn(body,"toolId") && raw.length>8000)return response(request,{error:"Demande trop volumineuse."},413);
          const suppliedKey=request.headers.get("Idempotency-Key");
          if(suppliedKey && (suppliedKey.length>128 || !/^[A-Za-z0-9._:-]+$/.test(suppliedKey)))return response(request,{error:"Clé d’idempotence invalide."},400);
          const idempotencyKey=suppliedKey||crypto.randomUUID();
          let result;
          if(Object.hasOwn(body,"task")) {
            if(Object.hasOwn(body,"title") || Object.hasOwn(body,"input") || typeof body.task!=="string") {
              return response(request,{error:"Pour une mission en langage naturel, envoie uniquement le champ task."},400);
            }
            let provider;
            try { provider=createConfiguredTextProvider(env); } catch {
              return response(request,{error:"La configuration du fournisseur IA est invalide.",code:"AI_PROVIDER_CONFIGURATION_INVALID"},503);
            }
            if(!provider) return response(request,{error:"Le moteur IA n’est pas encore activé sur cet environnement.",code:"AI_PROVIDER_UNAVAILABLE"},503);
            result=await createMissionFromTask(env,user.id,body.task,idempotencyKey,provider);
          } else if(Object.hasOwn(body,"toolId")) {
            if(Object.keys(body).length!==2 || body.toolId!=="text.analyze" || !body.input || typeof body.input!=="object" || Array.isArray(body.input) || Object.keys(body.input).length!==1 || typeof body.input.text!=="string") {
              return response(request,{error:"Pour une analyse locale, envoie toolId 'text.analyze' et input.text uniquement."},400);
            }
            result=await createTextAnalysisMission(env,user.id,body.input.text,idempotencyKey);
          } else {
            result=await createMission(env,user.id,body,idempotencyKey);
          }
          if(!result.ok)return response(request,{error:result.error.message,code:result.error.code},result.status);
          return response(request,{mission:result.mission,replayed:!!result.replayed},result.status);
        }
        if(request.method==="GET") {
          const missionId=path.slice("/api/missions/".length);
          if(!missionId || missionId.includes("/"))return response(request,{error:"Mission introuvable."},404);
          const mission=await getMission(env,user.id,missionId);
          return mission?response(request,{mission}):response(request,{error:"Mission introuvable."},404);
        }
        return response(request,{error:"Route introuvable."},404);
      }
      if(path==="/api/chat" && request.method==="POST") {
        const user=await currentUser(request,env);
        if(!user)return response(request,{error:"Connecte-toi pour utiliser l’assistant OpenGuide."},401);
        const allowed=await env.CHAT_LIMITER.limit({key:user.id});
        if(!allowed.success)return response(request,{error:"Tu as atteint la limite temporaire de messages. Réessaie dans une minute."},429);
        const rawBody=await request.text();
        if(new TextEncoder().encode(rawBody).byteLength>16000)return response(request,{error:"Demande trop volumineuse."},413);
        let body;
        try{body=JSON.parse(rawBody);}catch{return response(request,{error:"Corps JSON invalide."},400);}
        if(!body||typeof body!=="object"||Array.isArray(body)||!Array.isArray(body.messages)||body.messages.length<1||body.messages.length>12)return response(request,{error:"Historique invalide."},400);
        const messages=[];
        for(const m of body.messages){
          if(!m||typeof m!=="object"||Array.isArray(m)||!["user","assistant"].includes(m.role)||typeof m.content!=="string"||!m.content.trim()||m.content.length>4000)return response(request,{error:"Message invalide."},400);
          messages.push({role:m.role,content:m.content.trim()});
        }
        const system="Tu es ERGAVO, un assistant numérique professionnel, utile, clair et honnête. Réponds dans la langue de l'utilisateur. N'invente pas de faits. Si tu ne sais pas, dis-le. Tu n'as pas accès au web ni aux comptes de l'utilisateur.";
        let provider;
        try { provider=createConfiguredTextProvider(env); } catch {
          return response(request,{error:"La configuration du fournisseur IA est invalide.",code:"AI_PROVIDER_CONFIGURATION_INVALID"},503);
        }
        if(!provider) return response(request,{error:"Le moteur IA n’est pas encore activé sur cet environnement.",code:"AI_PROVIDER_UNAVAILABLE"},503);
        const result=await provider.generateText({
          system,
          prompt: messages[messages.length - 1].content,
          messages: [{ role: "system", content: system }, ...messages],
          maxTokens:700,
          temperature:0.6
        });
        return response(request,{answer:result.text,model:result.model,provider:result.provider});
      }
      return response(request,{error:"Route introuvable."},404);
    } catch(error) {
      console.error("OpenGuide API error",error?.stack||error); return response(request,{error:"Impossible de traiter la demande pour le moment."},500);
    }
  }
};