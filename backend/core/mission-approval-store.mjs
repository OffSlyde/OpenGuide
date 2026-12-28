const DEFAULT_TTL_MS = 15 * 60 * 1000;
const now = () => new Date().toISOString();
const parse = value => { try { return JSON.parse(value); } catch { return null; } };

async function fingerprint(action) {
  const canonical = JSON.stringify({
    missionId: action.missionId,
    stepId: action.stepId,
    toolId: action.toolId,
    input: action.input
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Persist a user-owned approval request for a still-pending mission step.
 * The server derives the action from persisted step data; callers cannot
 * supply an actor, fingerprint, or action payload.
 */
export async function createMissionApproval(env, userId, missionId, stepId, { ttlMs = DEFAULT_TTL_MS } = {}) {
  if (!Number.isInteger(ttlMs) || ttlMs < 1000 || ttlMs > 24 * 60 * 60 * 1000) {
    return { ok: false, status: 400, error: { code: "INVALID_APPROVAL_TTL" } };
  }
  const row = await env.DB.prepare(
    "SELECT m.id AS missionId,m.status AS missionStatus,s.id AS stepId,s.tool_id AS toolId,s.status AS stepStatus,s.input_json AS inputJson FROM missions m JOIN mission_steps s ON s.mission_id=m.id WHERE m.id=? AND m.user_id=? AND s.id=?"
  ).bind(missionId, userId, stepId).first();
  if (!row) return { ok: false, status: 404, error: { code: "MISSION_STEP_NOT_FOUND" } };
  if (row.missionStatus !== "running" || row.stepStatus !== "pending") {
    return { ok: false, status: 409, error: { code: "MISSION_STEP_NOT_PENDING" } };
  }
  const input = parse(row.inputJson);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, status: 409, error: { code: "MISSION_ACTION_INVALID" } };
  }
  const action = { missionId, stepId, toolId: row.toolId, input };
  const actionFingerprint = await fingerprint(action);
  const requestedAt = now();
  const expiresAt = new Date(Date.parse(requestedAt) + ttlMs).toISOString();
  const approvalId = crypto.randomUUID();
  const results = await env.DB.batch([
    env.DB.prepare("INSERT INTO mission_approvals (id,mission_id,step_id,user_id,tool_id,action_fingerprint,action_json,status,requested_at,expires_at) SELECT ?,?,?,?,?,?,?,'pending',?,? WHERE EXISTS (SELECT 1 FROM missions m JOIN mission_steps s ON s.mission_id=m.id WHERE m.id=? AND m.user_id=? AND m.status='running' AND s.id=? AND s.status='pending')").bind(approvalId,missionId,stepId,userId,row.toolId,actionFingerprint,JSON.stringify(action),requestedAt,expiresAt,missionId,userId,stepId),
    env.DB.prepare("UPDATE missions SET status='awaiting_approval',updated_at=?,lease_token=NULL,lease_expires_at=NULL,last_heartbeat_at=? WHERE id=? AND user_id=? AND status='running' AND EXISTS (SELECT 1 FROM mission_approvals WHERE id=? AND status='pending')").bind(requestedAt,requestedAt,missionId,userId,approvalId),
    env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,'approval_requested','running','awaiting_approval',?,? WHERE EXISTS (SELECT 1 FROM mission_approvals WHERE id=? AND status='pending')").bind(crypto.randomUUID(),missionId,JSON.stringify({approvalId,stepId,toolId:row.toolId,expiresAt}),requestedAt,approvalId)
  ]);
  if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) {
    return { ok: false, status: 409, error: { code: "APPROVAL_REQUEST_CONFLICT" } };
  }
  return { ok: true, status: 201, approval: { id: approvalId, missionId, stepId, toolId: row.toolId, input, status: "pending", requestedAt, expiresAt } };
}

export async function listPendingMissionApprovals(env, userId) {
  const at = now();
  const rows = await env.DB.prepare(
    "SELECT id,mission_id AS missionId,step_id AS stepId,tool_id AS toolId,action_json AS actionJson,requested_at AS requestedAt,expires_at AS expiresAt FROM mission_approvals WHERE user_id=? AND status='pending' AND expires_at>? ORDER BY requested_at DESC LIMIT 50"
  ).bind(userId,at).all();
  return (rows.results || []).map(row => ({
    id: row.id, missionId: row.missionId, stepId: row.stepId, toolId: row.toolId,
    action: parse(row.actionJson), requestedAt: row.requestedAt, expiresAt: row.expiresAt
  }));
}

/** Decide only on a pending, unexpired request owned by the authenticated user. */
export async function decideMissionApproval(env, userId, missionId, approvalId, decision) {
  if (!["approved", "rejected"].includes(decision)) {
    return { ok: false, status: 400, error: { code: "INVALID_APPROVAL_DECISION" } };
  }
  const at = now();
  const row = await env.DB.prepare(
    "SELECT id,step_id AS stepId,action_fingerprint AS actionFingerprint,expires_at AS expiresAt,status FROM mission_approvals WHERE id=? AND mission_id=? AND user_id=?"
  ).bind(approvalId,missionId,userId).first();
  if (!row) return { ok: false, status: 404, error: { code: "APPROVAL_NOT_FOUND" } };
  if (row.status !== "pending") return { ok: false, status: 409, error: { code: "APPROVAL_ALREADY_DECIDED" } };
  if (!Number.isFinite(Date.parse(row.expiresAt)) || Date.parse(row.expiresAt) <= Date.parse(at)) {
    await env.DB.batch([
      env.DB.prepare("UPDATE mission_approvals SET status='expired',decided_at=? WHERE id=? AND mission_id=? AND user_id=? AND status='pending'").bind(at,approvalId,missionId,userId),
      env.DB.prepare("UPDATE missions SET status='cancelled',error_code='APPROVAL_EXPIRED',updated_at=? WHERE id=? AND user_id=? AND status='awaiting_approval' AND EXISTS (SELECT 1 FROM mission_approvals WHERE id=? AND status='expired')").bind(at,missionId,userId,approvalId),
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,'approval_expired','awaiting_approval','cancelled',?,? WHERE EXISTS (SELECT 1 FROM mission_approvals WHERE id=? AND status='expired')").bind(crypto.randomUUID(),missionId,JSON.stringify({approvalId,stepId:row.stepId}),at,approvalId)
    ]);
    return { ok: false, status: 409, error: { code: "APPROVAL_EXPIRED" } };
  }
  const actionRow = await env.DB.prepare(
    "SELECT action_json AS actionJson FROM mission_approvals WHERE id=? AND mission_id=? AND user_id=?"
  ).bind(approvalId,missionId,userId).first();
  const storedAction = parse(actionRow?.actionJson);
  if (!storedAction || storedAction.missionId !== missionId || storedAction.stepId !== row.stepId ||
      typeof storedAction.toolId !== "string" || !storedAction.input || typeof storedAction.input !== "object" ||
      Array.isArray(storedAction.input) || await fingerprint(storedAction) !== row.actionFingerprint) {
    return { ok: false, status: 409, error: { code: "APPROVAL_ACTION_INTEGRITY_FAILED" } };
  }
  const results = await env.DB.batch([
    env.DB.prepare("UPDATE mission_approvals SET status=?,decided_at=?,decided_by=? WHERE id=? AND mission_id=? AND user_id=? AND status='pending' AND expires_at>? AND EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND status='awaiting_approval')").bind(decision,at,userId,approvalId,missionId,userId,at,missionId,userId),
    env.DB.prepare("UPDATE missions SET status=?,error_code=?,updated_at=? WHERE id=? AND user_id=? AND status='awaiting_approval' AND EXISTS (SELECT 1 FROM mission_approvals WHERE id=? AND status=?)").bind(decision === "rejected" ? "cancelled" : "awaiting_approval",decision === "rejected" ? "APPROVAL_REJECTED" : null,at,missionId,userId,approvalId,decision),
    env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM mission_approvals WHERE id=? AND status=?) AND EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND status=?)").bind(crypto.randomUUID(),missionId,decision === "approved" ? "approval_granted" : "approval_rejected","awaiting_approval",decision === "approved" ? "awaiting_approval" : "cancelled",JSON.stringify({approvalId,stepId:row.stepId,actionFingerprint:row.actionFingerprint}),at,approvalId,decision,missionId,userId,decision === "rejected" ? "cancelled" : "awaiting_approval")
  ]);
  if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) {
    return { ok: false, status: 409, error: { code: "APPROVAL_DECISION_CONFLICT" } };
  }
  return { ok: true, status: 200, approval: { id: approvalId, missionId, stepId: row.stepId, status: decision, decidedAt: at } };
}
