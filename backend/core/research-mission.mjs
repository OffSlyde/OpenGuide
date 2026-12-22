import { buildResearchReport } from "./research-pipeline.mjs";
import { createMockResearchProvider } from "./research-provider.mjs";
import { validateResearchQuestion } from "./research-schemas.mjs";
import { getMission } from "./mission-service.mjs";

const now = () => new Date().toISOString();

function sameQuestion(left, right) {
  if (!left || !right) return false;
  const leftScope = JSON.stringify(Object.entries(left.scope || {}).sort(([a], [b]) => a.localeCompare(b)));
  const rightScope = JSON.stringify(Object.entries(right.scope || {}).sort(([a], [b]) => a.localeCompare(b)));
  return left.version === right.version && left.text === right.text &&
    left.metier === right.metier && left.maxSources === right.maxSources &&
    leftScope === rightScope;
}

async function findExisting(env, userId, key) {
  const row = await env.DB.prepare(
    "SELECT id,goal FROM missions WHERE user_id=? AND idempotency_key=?"
  ).bind(userId, key).first();
  return row ? { row, mission: await getMission(env, userId, row.id) } : null;
}

/**
 * Run a read-only research mission from an injected provider.
 * Research results are persisted in the existing mission lifecycle; source claims
 * remain evidence-linked and are never promoted to long-term knowledge here.
 */
export async function createResearchMission(env, userId, question, idempotencyKey, provider = createMockResearchProvider()) {
  const checked = validateResearchQuestion(question);
  if (!checked.ok) return { ok: false, status: 400, error: { code: checked.code, message: "La question de recherche est invalide." } };
  if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(idempotencyKey)) {
    return { ok: false, status: 400, error: { code: "INVALID_IDEMPOTENCY_KEY", message: "Clé d’idempotence invalide." } };
  }

  const goal = checked.value.text.trim();
  const existing = await findExisting(env, userId, idempotencyKey);
  if (existing) {
    if (existing.row.goal === goal && existing.mission?.toolId === "research.evidence" &&
        sameQuestion(existing.mission.input, checked.value)) {
      return { ok: true, status: 200, mission: existing.mission, replayed: true };
    }
    return { ok: false, status: 409, error: { code: "IDEMPOTENCY_CONFLICT", message: "Cette clé d’idempotence a déjà été utilisée pour une autre mission." } };
  }

  const research = await buildResearchReport(checked.value, provider);
  if (!research.ok) {
    const status = research.code === "RESEARCH_PROVIDER_FAILED" ? 503 : 422;
    return { ok: false, status, error: { code: research.code, message: "La recherche n’a pas pu produire un rapport exploitable." } };
  }

  const report = research.report;
  const missionId = crypto.randomUUID();
  const stepId = crypto.randomUUID();
  const createdAt = now();
  const title = "Recherche : " + goal.slice(0, 100);
  const plan = {
    version: 1,
    objective: goal,
    strategy: "Rechercher dans les sources autorisées, vérifier les extraits et conserver les contradictions.",
    steps: [{ id: stepId, order: 1, toolId: "research.evidence", input: checked.value, expectedOutput: { value: "research_report_v1" }, verification: "Vérifier la structure, les liens entre preuves et sources, la portée et le statut des éléments." }]
  };
  const verification = {
    passed: true,
    code: "REPORT_INTEGRITY_VERIFIED",
    checks: ["question_schema", "source_schema", "excerpt_source_linkage", "scope_classification", "freshness_classification", "conflict_preservation"],
    researchStatus: report.status
  };

  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO missions (id,user_id,idempotency_key,title,goal,status,tool_id,input_json,plan_json,created_at,updated_at) VALUES (?,?,?,?,?,'planning',?,?,?,?,?)")
        .bind(missionId, userId, idempotencyKey, title, goal, "research.evidence", JSON.stringify(checked.value), JSON.stringify(plan), createdAt, createdAt),
      env.DB.prepare("INSERT INTO mission_steps (id,mission_id,step_order,tool_id,status,input_json,created_at,updated_at) VALUES (?,?,1,'research.evidence','pending',?,?,?)")
        .bind(stepId, missionId, JSON.stringify(checked.value), createdAt, createdAt),
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?, 'mission_created',NULL,'planning',?,?)")
        .bind(crypto.randomUUID(), missionId, JSON.stringify({ planner: "research-fixture", reportVersion: report.version }), createdAt)
    ]);
  } catch (error) {
    const replay = await findExisting(env, userId, idempotencyKey);
    if (replay?.row.goal === goal && replay.mission?.toolId === "research.evidence" &&
        sameQuestion(replay.mission.input, checked.value)) {
      return { ok: true, status: 200, mission: replay.mission, replayed: true };
    }
    if (replay) return { ok: false, status: 409, error: { code: "IDEMPOTENCY_CONFLICT", message: "Cette clé d’idempotence a déjà été utilisée." } };
    throw error;
  }

  const startedAt = now();
  await env.DB.batch([
    env.DB.prepare("UPDATE missions SET status='running',updated_at=? WHERE id=? AND user_id=? AND status='planning'").bind(startedAt, missionId, userId),
    env.DB.prepare("UPDATE mission_steps SET status='running',started_at=?,updated_at=? WHERE id=? AND mission_id=? AND status='pending'").bind(startedAt, startedAt, stepId, missionId),
    env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?, 'execution_started','planning','running','{}',?)").bind(crypto.randomUUID(), missionId, startedAt)
  ]);

  const finishedAt = now();
  await env.DB.batch([
    env.DB.prepare("UPDATE missions SET status='verifying',updated_at=? WHERE id=? AND user_id=? AND status='running'").bind(finishedAt, missionId, userId),
    env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?, 'verification_started','running','verifying','{}',?)").bind(crypto.randomUUID(), missionId, finishedAt),
    env.DB.prepare("UPDATE mission_steps SET status='completed',output_json=?,verification_json=?,completed_at=?,updated_at=? WHERE id=? AND mission_id=? AND status='running'")
      .bind(JSON.stringify(report), JSON.stringify(verification), finishedAt, finishedAt, stepId, missionId),
    env.DB.prepare("UPDATE missions SET status='completed',result_json=?,verification_json=?,completed_at=?,updated_at=? WHERE id=? AND user_id=? AND status='verifying'")
      .bind(JSON.stringify(report), JSON.stringify(verification), finishedAt, finishedAt, missionId, userId),
    env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?, 'mission_verified','verifying','completed',?,?)")
      .bind(crypto.randomUUID(), missionId, JSON.stringify({ toolId: "research.evidence", reportStatus: report.status }), finishedAt)
  ]);

  return { ok: true, status: 201, mission: await getMission(env, userId, missionId), replayed: false };
}
