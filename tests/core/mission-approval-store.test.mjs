import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { webcrypto } from "node:crypto";
import { createMissionApproval, decideMissionApproval, listPendingMissionApprovals } from "../../backend/core/mission-approval-store.mjs";

globalThis.crypto ??= webcrypto;
const runtime = readFileSync(new URL("../../migrations/0003_mission_runtime.sql", import.meta.url), "utf8");
const recovery = readFileSync(new URL("../../migrations/0004_mission_recovery.sql", import.meta.url), "utf8");
const approvals = readFileSync(new URL("../../migrations/0008_mission_approvals.sql", import.meta.url), "utf8");

class TestD1 {
  constructor() {
    this.raw = new DatabaseSync(":memory:");
    this.raw.exec("PRAGMA foreign_keys=ON");
    this.raw.exec("CREATE TABLE users (id TEXT PRIMARY KEY,email TEXT NOT NULL,created_at TEXT NOT NULL)");
    this.raw.exec(runtime);
    this.raw.exec(recovery);
    this.raw.exec(approvals);
  }
  prepare(sql) {
    const db=this;
    return {
      sql, args: [],
      bind(...values) { this.args=values; return this; },
      first() { return db.raw.prepare(sql).get(...this.args) ?? null; },
      all() { return { results: db.raw.prepare(sql).all(...this.args) }; },
      run() { const r=db.raw.prepare(sql).run(...this.args); return {meta:{changes:Number(r.changes)}}; }
    };
  }
  batch(statements) {
    this.raw.exec("BEGIN");
    try {
      const results=statements.map(s=>{const r=this.raw.prepare(s.sql).run(...s.args);return {meta:{changes:Number(r.changes)}};});
      this.raw.exec("COMMIT"); return results;
    } catch(error) { this.raw.exec("ROLLBACK"); throw error; }
  }
  close(){this.raw.close();}
}
function seed(db, userId="owner") {
  const at=new Date().toISOString();
  db.raw.prepare("INSERT INTO users(id,email,created_at) VALUES(?,?,?)").run(userId,userId+"@test.invalid",at);
  db.raw.prepare("INSERT INTO missions(id,user_id,idempotency_key,title,goal,status,tool_id,input_json,plan_json,created_at,updated_at) VALUES(?,?,?,?,?,'running',?,?,?, ?,?)")
    .run("mission-1",userId,"key-1","Test","Test mission","future.write", "{}", JSON.stringify({version:1}),at,at);
  db.raw.prepare("INSERT INTO mission_steps(id,mission_id,step_order,tool_id,status,input_json,created_at,updated_at) VALUES('step-1','mission-1',1,'future.write','pending','{\"recordId\":\"record-7\",\"value\":\"approved-only\"}',?,?)")
    .run(at,at);
}

test("approval request is derived from persisted step and pauses the mission", async()=>{
  const db=new TestD1(); seed(db); const env={DB:db};
  try {
    const result=await createMissionApproval(env,"owner","mission-1","step-1");
    assert.equal(result.ok,true);
    assert.equal(result.approval.status,"pending");
    assert.equal(result.approval.input.recordId,"record-7");
    assert.equal(db.raw.prepare("SELECT status FROM missions WHERE id='mission-1'").get().status,"awaiting_approval");
    const rows=await listPendingMissionApprovals(env,"owner");
    assert.equal(rows.length,1);
    assert.equal(rows[0].action.input.value,"approved-only");
    assert.equal((await listPendingMissionApprovals(env,"other")).length,0);
  } finally { db.close(); }
});

test("approval requests are owner-scoped and require a running mission with a pending step", async()=>{
  const db=new TestD1(); seed(db); const env={DB:db};
  try {
    const foreign=await createMissionApproval(env,"intruder","mission-1","step-1");
    assert.equal(foreign.status,404);
    db.raw.prepare("UPDATE mission_steps SET status='completed' WHERE id='step-1'").run();
    const completed=await createMissionApproval(env,"owner","mission-1","step-1");
    assert.equal(completed.status,409);
  } finally { db.close(); }
});

test("only the owner can decide a pending approval and decisions are one-time", async()=>{
  const db=new TestD1(); seed(db); const env={DB:db};
  try {
    const created=await createMissionApproval(env,"owner","mission-1","step-1");
    const foreign=await decideMissionApproval(env,"intruder","mission-1",created.approval.id,"approved");
    assert.equal(foreign.status,404);
    const approved=await decideMissionApproval(env,"owner","mission-1",created.approval.id,"approved");
    assert.equal(approved.ok,true);
    assert.equal(approved.approval.status,"approved");
    const replay=await decideMissionApproval(env,"owner","mission-1",created.approval.id,"rejected");
    assert.equal(replay.status,409);
    assert.equal(db.raw.prepare("SELECT status,decided_by FROM mission_approvals WHERE id=?").get(created.approval.id).decided_by,"owner");
    assert.equal(db.raw.prepare("SELECT status FROM missions WHERE id='mission-1'").get().status,"awaiting_approval");
  } finally { db.close(); }
});

test("rejection cancels the mission and expired requests cannot be approved", async()=>{
  const db=new TestD1(); seed(db); const env={DB:db};
  try {
    const rejected=await createMissionApproval(env,"owner","mission-1","step-1");
    const decision=await decideMissionApproval(env,"owner","mission-1",rejected.approval.id,"rejected");
    assert.equal(decision.approval.status,"rejected");
    assert.equal(db.raw.prepare("SELECT status,error_code FROM missions WHERE id='mission-1'").get().error_code,"APPROVAL_REJECTED");
  } finally { db.close(); }

  const expiredDb=new TestD1(); seed(expiredDb); const expiredEnv={DB:expiredDb};
  try {
    const created=await createMissionApproval(expiredEnv,"owner","mission-1","step-1",{ttlMs:1000});
    expiredDb.raw.prepare("UPDATE mission_approvals SET expires_at=? WHERE id=?").run(new Date(Date.now()-1000).toISOString(),created.approval.id);
    const decision=await decideMissionApproval(expiredEnv,"owner","mission-1",created.approval.id,"approved");
    assert.equal(decision.status,409);
    assert.equal(decision.error.code,"APPROVAL_EXPIRED");
    assert.equal(expiredDb.raw.prepare("SELECT status FROM mission_approvals WHERE id=?").get(created.approval.id).status,"expired");
    assert.equal(expiredDb.raw.prepare("SELECT status,error_code FROM missions WHERE id='mission-1'").get().status,"cancelled");
    assert.equal(expiredDb.raw.prepare("SELECT error_code FROM missions WHERE id='mission-1'").get().error_code,"APPROVAL_EXPIRED");
  } finally { expiredDb.close(); }
});

test("approval refuses a tampered persisted action fingerprint", async()=>{
  const db=new TestD1(); seed(db); const env={DB:db};
  try {
    const created=await createMissionApproval(env,"owner","mission-1","step-1");
    db.raw.prepare("UPDATE mission_approvals SET action_json=? WHERE id=?").run(JSON.stringify({
      missionId:"mission-1",stepId:"step-1",toolId:"future.write",input:{recordId:"changed",value:"tampered"}
    }),created.approval.id);
    const decision=await decideMissionApproval(env,"owner","mission-1",created.approval.id,"approved");
    assert.equal(decision.status,409);
    assert.equal(decision.error.code,"APPROVAL_ACTION_INTEGRITY_FAILED");
    assert.equal(db.raw.prepare("SELECT status FROM mission_approvals WHERE id=?").get(created.approval.id).status,"pending");
  } finally { db.close(); }
});
