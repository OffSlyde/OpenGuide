import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { webcrypto } from "node:crypto";
import worker from "../../backend/worker.js";

globalThis.crypto ??= webcrypto;
const ORIGIN="https://openguide.7dwmf9z454.workers.dev";
const MIGRATION=readFileSync(new URL("../../migrations/0005_email_verification.sql",import.meta.url),"utf8");
const MFA_MIGRATION=readFileSync(new URL("../../migrations/0006_totp_mfa.sql",import.meta.url),"utf8");

class SQLiteD1 {
  constructor(){
    this.raw=new DatabaseSync(":memory:");
    this.raw.exec("PRAGMA foreign_keys=ON;");
    this.raw.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT NOT NULL,password_hash TEXT NOT NULL,created_at TEXT NOT NULL,first_name TEXT,last_name TEXT,display_name TEXT,profession TEXT,bio TEXT,avatar_data TEXT);`);
    this.raw.exec("CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),token_hash TEXT NOT NULL,expires_at TEXT NOT NULL,created_at TEXT NOT NULL);");
    this.raw.exec(MIGRATION);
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
