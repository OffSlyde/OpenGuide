import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { webcrypto } from "node:crypto";
import worker from "../../backend/worker.js";
import { generateTotpCode } from "../../backend/core/totp.mjs";

globalThis.crypto ??= webcrypto;
const ORIGIN="https://openguide.7dwmf9z454.workers.dev";
const MIGRATION=readFileSync(new URL("../../migrations/0005_email_verification.sql",import.meta.url),"utf8");
const MFA_MIGRATION=readFileSync(new URL("../../migrations/0006_totp_mfa.sql",import.meta.url),"utf8");
const MFA_MIGRATION=readFileSync(new URL("../../migrations/0006_totp_mfa.sql",import.meta.url),"utf8");

class SQLiteD1 {
  constructor(){
    this.raw=new DatabaseSync(":memory:");
    this.raw.exec("PRAGMA foreign_keys=ON;");
    this.raw.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT NOT NULL,password_hash TEXT NOT NULL,created_at TEXT NOT NULL,first_name TEXT,last_name TEXT,display_name TEXT,profession TEXT,bio TEXT,avatar_data TEXT);`);
    this.raw.exec("CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),token_hash TEXT NOT NULL,expires_at TEXT NOT NULL,created_at TEXT NOT NULL);");
    this.raw.exec(MIGRATION);
    this.raw.exec(MFA_MIGRATION);
    this.raw.exec(MFA_MIGRATION);
  }
  prepare(sql){const db=this;return {sql,args:[],bind(...args){this.args=args;return this;},first(){return db.raw.prepare(sql).get(...this.args)||null;},all(){return {results:db.raw.prepare(sql).all(...this.args)};},run(){const r=db.raw.prepare(sql).run(...this.args);return {meta:{changes:Number(r.changes)}};}};}
  batch(items){this.raw.exec("BEGIN");try{const out=items.map(x=>{const r=this.raw.prepare(x.sql).run(...x.args);return {meta:{changes:Number(r.changes)}};});this.raw.exec("COMMIT");return out;}catch(e){this.raw.exec("ROLLBACK");throw e;}}
  close(){this.raw.close();}
}
function env(DB){return {DB,AUTH_LIMITER:{async limit(){return {success:true};}},BREVO_API_KEY:"test-key",MAIL_FROM:"noreply@example.test",APP_URL:"https://openguide.example.test",TOTP_ENCRYPTION_KEY:Buffer.alloc(32,9).toString("base64url")};}
function req(path,{method="GET",body}={}){return new Request("https://api.example.test"+path,{method,headers:{Origin:ORIGIN,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});}
const registration={email:"person@example.test",password:"SecurePass!234",firstName:"Test",lastName:"User",displayName:"Test User",profession:"Tester"};

test("registration creates a pending account without a session and verification unlocks login",async()=>{
 const db=new SQLiteD1(),oldFetch=globalThis.fetch;let sent;
 globalThis.fetch=async(url,options)=>{sent=JSON.parse(options.body);return new Response("{}",{status:201});};
 try{
  const e=env(db);
  const created=await worker.fetch(req("/api/auth/register",{method:"POST",body:registration}),e);
  assert.equal(created.status,202);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM sessions").get().n,0);
  assert.equal(db.raw.prepare("SELECT email_verification_required AS required FROM users").get().required,1);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM email_verification_tokens").get().n,1);
  assert.match(sent.textContent,/\/api\/auth\/verify-email\?token=/);
  const login=await worker.fetch(req("/api/auth/login",{method:"POST",body:{email:registration.email,password:registration.password}}),e);
  assert.equal(login.status,403);
  const verifyUrl=new URL(sent.textContent.match(/https:\/\/\S+/)[0]);
  const token=verifyUrl.searchParams.get("token");
  const verified=await worker.fetch(req("/api/auth/verify-email?token="+encodeURIComponent(token)),e);
  assert.equal(verified.status,302);
  assert.match(verified.headers.get("Location"),/verification=success/);
  assert.equal(db.raw.prepare("SELECT email_verification_required AS required,email_verified_at AS verified FROM users").get().required,0);
  const second=await worker.fetch(req("/api/auth/verify-email?token="+encodeURIComponent(token)),e);
  assert.match(second.headers.get("Location"),/verification=invalid/);
  const loginAfter=await worker.fetch(req("/api/auth/login",{method:"POST",body:{email:registration.email,password:registration.password}}),e);
  assert.equal(loginAfter.status,200);
  assert.match(loginAfter.headers.get("Set-Cookie"),/og_session=/);
 }finally{globalThis.fetch=oldFetch;db.close();}
});

test("registration does not leave an account behind when provider delivery fails",async()=>{
 const db=new SQLiteD1(),oldFetch=globalThis.fetch;globalThis.fetch=async()=>new Response("unavailable",{status:503});
 try{
  const result=await worker.fetch(req("/api/auth/register",{method:"POST",body:registration}),env(db));
  assert.equal(result.status,503);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM users").get().n,0);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM sessions").get().n,0);
 }finally{globalThis.fetch=oldFetch;db.close();}
});

test("TOTP enrollment gates login and recovery codes are single-use",async()=>{
 const db=new SQLiteD1(),oldFetch=globalThis.fetch;let sent;
 globalThis.fetch=async(url,options)=>{sent=JSON.parse(options.body);return new Response("{}",{status:201});};
 try{
  const e=env(db);
  const created=await worker.fetch(req("/api/auth/register",{method:"POST",body:registration}),e);assert.equal(created.status,202);
  const link=new URL(sent.textContent.match(/https:\\/\\/\\S+/)[0]),token=link.searchParams.get("token");
  await worker.fetch(req("/api/auth/verify-email?token="+encodeURIComponent(token)),e);
  const login=await worker.fetch(req("/api/auth/login",{method:"POST",body:{email:registration.email,password:registration.password}}),e);
  assert.equal(login.status,200);
  const cookie=login.headers.get("Set-Cookie").split(";")[0];
  const start=await worker.fetch(new Request("https://api.example.test/api/auth/mfa/enroll/start",{method:"POST",headers:{Cookie:cookie}}),e);
  assert.equal(start.status,200);const enrollment=await start.json();
  const code=await generateTotpCode(enrollment.secret);
  const confirmed=await worker.fetch(req("/api/auth/mfa/enroll/confirm",{method:"POST",body:{code}}).clone(),{...e});
  // Confirmation requires the authenticated session cookie.
  assert.equal(confirmed.status,401);
  const confirmRequest=new Request("https://api.example.test/api/auth/mfa/enroll/confirm",{method:"POST",headers:{Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify({code})});
  const confirmation=await worker.fetch(confirmRequest,e);assert.equal(confirmation.status,200);
  const recovery=await confirmation.json();assert.equal(recovery.recoveryCodes.length,10);
  const gated=await worker.fetch(req("/api/auth/login",{method:"POST",body:{email:registration.email,password:registration.password}}),e);
  assert.equal(gated.status,202);const challenge=(await gated.json()).challenge;assert.ok(challenge);assert.equal(gated.headers.get("Set-Cookie"),null);
  const currentCode=await generateTotpCode(enrollment.secret,Math.floor(Date.now()/30000)+1);
  const verified=await worker.fetch(req("/api/auth/mfa/verify",{method:"POST",body:{challenge,code:currentCode}}),e);
  assert.equal(verified.status,200);assert.match(verified.headers.get("Set-Cookie"),/og_session=/);
  const replay=await worker.fetch(req("/api/auth/mfa/verify",{method:"POST",body:{challenge,code:currentCode}}),e);assert.equal(replay.status,401);
  const second=await worker.fetch(req("/api/auth/login",{method:"POST",body:{email:registration.email,password:registration.password}}),e);
  const challenge2=(await second.json()).challenge;
  const recoveryLogin=await worker.fetch(req("/api/auth/mfa/verify",{method:"POST",body:{challenge:challenge2,code:recovery.recoveryCodes[0],recoveryCode:recovery.recoveryCodes[0]}}),e);
  assert.equal(recoveryLogin.status,200);
  const third=await worker.fetch(req("/api/auth/login",{method:"POST",body:{email:registration.email,password:registration.password}}),e);
  const challenge3=(await third.json()).challenge;
  const recoveryReplay=await worker.fetch(req("/api/auth/mfa/verify",{method:"POST",body:{challenge:challenge3,code:recovery.recoveryCodes[0],recoveryCode:recovery.recoveryCodes[0]}}),e);
  assert.equal(recoveryReplay.status,401);
 }finally{globalThis.fetch=oldFetch;db.close();}
});
