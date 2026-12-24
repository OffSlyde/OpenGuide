import {
  executeRegisteredTool,
  resolveMissionStepInput,
  validateMissionPlan,
  verifyToolResult
} from "./mission-engine.mjs";
import { getMission } from "./mission-service.mjs";

const LEASE_MS = 120_000;
const STALE_EXECUTION_MS = 120_000;
const now = () => new Date().toISOString();
const parse = value => { try { return JSON.parse(value); } catch { return null; } };
const event = (env, missionId, type, fromStatus, toStatus, details, at) =>
  env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), missionId, type, fromStatus, toStatus, JSON.stringify(details || {}), at);

function safeCompletedStep(logicalStep, persisted, completedOutputs) {
  if (persisted.status !== "completed" || persisted.toolId !== "math.calculate") return null;
  const input = parse(persisted.inputJson);
  const output = parse(persisted.outputJson);
  const storedVerification = parse(persisted.verificationJson);
  if (!input || !output || storedVerification?.passed !== true) return null;
  const expectedInput = resolveMissionStepInput(logicalStep, completedOutputs);
  if (JSON.stringify(input) !== JSON.stringify(expectedInput)) return null;
  const verification = verifyToolResult(persisted.toolId, input, output);
  if (!verification.passed) return null;
  return { output, verification };
}

/**
 * Resume only an abandoned running mission. Claiming uses one conditional
 * UPDATE ... RETURNING statement so concurrent callers cannot both win.
 * Only the pure arithmetic tool is eligible for retry in this first slice.
 */
export async function resumeMission(env, userId, missionId) {
  const claimedAt = now();
  const staleBefore = new Date(Date.now() - STALE_EXECUTION_MS).toISOString();
  const leaseExpiresAt = new Date(Date.now() + LEASE_MS).toISOString();
  const leaseToken = crypto.randomUUID();
  const claim = await env.DB.prepare(
    "UPDATE missions SET lease_token=?,lease_expires_at=?,last_heartbeat_at=?,recovery_count=recovery_count+1,updated_at=? WHERE id=? AND user_id=? AND status='running' AND updated_at<=? AND (lease_token IS NULL OR lease_expires_at<=?) RETURNING id"
  ).bind(leaseToken, leaseExpiresAt, claimedAt, claimedAt, missionId, userId, staleBefore, claimedAt).first();

  if (!claim) {
    const owned = await env.DB.prepare("SELECT id FROM missions WHERE id=? AND user_id=?").bind(missionId, userId).first();
    return owned
      ? { ok: false, status: 409, error: { code: "MISSION_NOT_RECOVERABLE", message: "Cette mission n'est pas interrompue depuis assez longtemps ou est déjà prise en charge." } }
      : { ok: false, status: 404, error: { code: "MISSION_NOT_FOUND", message: "Mission introuvable." } };
  }

  try {
    const claimedEvent = await env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,'mission_recovery_claimed','running','running',?,? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=? AND status='running')")
      .bind(crypto.randomUUID(), missionId, JSON.stringify({ leaseExpiresAt }), claimedAt, missionId, userId, leaseToken).run();
    if (!claimedEvent.meta?.changes) throw new Error("MISSION_LEASE_LOST");
    const mission = await env.DB.prepare("SELECT plan_json AS planJson FROM missions WHERE id=? AND user_id=? AND lease_token=?")
      .bind(missionId, userId, leaseToken).first();
    const checked = validateMissionPlan(parse(mission?.planJson));
    if (!checked.ok) throw new Error("PERSISTED_PLAN_INVALID");
    const rows = await env.DB.prepare("SELECT id,step_order AS stepOrder,tool_id AS toolId,status,input_json AS inputJson,output_json AS outputJson,verification_json AS verificationJson FROM mission_steps WHERE mission_id=? ORDER BY step_order")
      .bind(missionId).all();
    const persistedSteps = rows.results || [];
    if (persistedSteps.length !== checked.value.steps.length) throw new Error("PERSISTED_STEP_COUNT_MISMATCH");

    const completedOutputs = new Map();
    let finalOutput = null;
    let finalVerification = null;
    let foundIncomplete = false;
    for (let index = 0; index < checked.value.steps.length; index += 1) {
      const logicalStep = checked.value.steps[index];
      const persisted = persistedSteps[index];
      if (persisted.stepOrder !== index + 1 || persisted.toolId !== logicalStep.toolId) throw new Error("PERSISTED_STEP_MAPPING_INVALID");
      if (persisted.status === "completed") {
        if (foundIncomplete) throw new Error("COMPLETED_STEP_AFTER_INCOMPLETE_STEP");
        const verified = safeCompletedStep(logicalStep, persisted, completedOutputs);
        if (!verified) throw new Error("COMPLETED_STEP_NOT_VERIFIED");
        completedOutputs.set(logicalStep.id, { output: verified.output, verification: verified.verification });
        finalOutput = verified.output;
        finalVerification = verified.verification;
        continue;
      }
      if (!["pending", "running"].includes(persisted.status)) throw new Error("MISSION_STEP_STATE_INVALID");
      foundIncomplete = true;
      if (logicalStep.toolId !== "math.calculate") throw new Error("TOOL_NOT_SAFE_TO_RETRY");
      const resolvedInput = resolveMissionStepInput(logicalStep, completedOutputs);
      const startedAt = now();
      const started = await env.DB.prepare("UPDATE mission_steps SET status='running',input_json=?,attempt_count=attempt_count+1,last_error_code=NULL,started_at=COALESCE(started_at,?),updated_at=? WHERE id=? AND mission_id=? AND status IN ('pending','running') AND EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=?)")
        .bind(JSON.stringify(resolvedInput), startedAt, startedAt, persisted.id, missionId, missionId, userId, leaseToken).run();
      if (!started.meta?.changes) throw new Error("MISSION_LEASE_LOST");
      await env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=? AND status='running')")
        .bind(crypto.randomUUID(), missionId, "step_recovery_started", persisted.status, "running", JSON.stringify({ stepId: logicalStep.id, persistedStepId: persisted.id, order: index + 1, toolId: logicalStep.toolId }), startedAt, missionId, userId, leaseToken).run();

      const output = executeRegisteredTool(logicalStep.toolId, resolvedInput);
      const verification = verifyToolResult(logicalStep.toolId, resolvedInput, output);
      if (!verification.passed) throw new Error("VERIFICATION_FAILED");
      const completedAt = now();
      const saved = await env.DB.prepare("UPDATE mission_steps SET status='completed',output_json=?,verification_json=?,completed_at=?,updated_at=?,last_error_code=NULL WHERE id=? AND mission_id=? AND status='running' AND EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=?)")
        .bind(JSON.stringify(output), JSON.stringify(verification), completedAt, completedAt, persisted.id, missionId, missionId, userId, leaseToken).run();
      if (!saved.meta?.changes) throw new Error("MISSION_LEASE_LOST");
      await env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=? AND status='running')")
        .bind(crypto.randomUUID(), missionId, "step_recovered_and_verified", "running", "completed", JSON.stringify({ stepId: logicalStep.id, order: index + 1, verificationCode: verification.code }), completedAt, missionId, userId, leaseToken).run();
      completedOutputs.set(logicalStep.id, { output, verification });
      finalOutput = output;
      finalVerification = verification;
    }

    if (!finalOutput || !finalVerification?.passed) throw new Error("MISSION_HAS_NO_VERIFIED_RESULT");
    const finishedAt = now();
    const finalized = await env.DB.batch([
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,'mission_recovered','running','completed',?,? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=? AND status='running')")
        .bind(crypto.randomUUID(), missionId, JSON.stringify({ verificationCode: finalVerification.code }), finishedAt, missionId, userId, leaseToken),
      env.DB.prepare("UPDATE missions SET status='completed',result_json=?,verification_json=?,completed_at=?,updated_at=?,lease_token=NULL,lease_expires_at=NULL,last_heartbeat_at=? WHERE id=? AND user_id=? AND lease_token=? AND status='running'")
        .bind(JSON.stringify(finalOutput), JSON.stringify(finalVerification), finishedAt, finishedAt, finishedAt, missionId, userId, leaseToken)
    ]);
    if (!finalized[1]?.meta?.changes) throw new Error("MISSION_LEASE_LOST");
    return { ok: true, status: 200, mission: await getMission(env, userId, missionId), replayed: false };
  } catch (error) {
    const failedAt = now();
    const code = String(error?.message || "RECOVERY_FAILED").slice(0, 100);
    await env.DB.batch([
      env.DB.prepare("UPDATE mission_steps SET status='failed',last_error_code=?,updated_at=? WHERE mission_id=? AND status='running' AND EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=?)").bind(code, failedAt, missionId, missionId, userId, leaseToken),
      env.DB.prepare("UPDATE mission_steps SET status='skipped',updated_at=? WHERE mission_id=? AND status='pending' AND EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=?)").bind(failedAt, missionId, missionId, userId, leaseToken),
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=? AND status='running')")
        .bind(crypto.randomUUID(), missionId, "mission_recovery_failed", "running", "failed", JSON.stringify({ errorCode: code }), failedAt, missionId, userId, leaseToken),
      env.DB.prepare("UPDATE missions SET status='failed',error_code=?,updated_at=?,lease_token=NULL,lease_expires_at=NULL,last_heartbeat_at=? WHERE id=? AND user_id=? AND lease_token=? AND status='running'").bind(code, failedAt, failedAt, missionId, userId, leaseToken)
    ]);
    if (code === "MISSION_LEASE_LOST") return { ok: false, status: 409, error: { code, message: "La mission a été reprise par un autre processus. Recharge son état." } };
    return { ok: false, status: 500, error: { code, message: "La reprise a échoué et la mission a été arrêtée par sécurité." } };
  }
}
