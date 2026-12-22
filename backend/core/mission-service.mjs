import {
  createMissionPlan,
  executeRegisteredTool,
  validateMissionRequest,
  verifyToolResult
} from "./mission-engine.mjs";

const now = () => new Date().toISOString();
const parseJson = value => {
  try { return JSON.parse(value); } catch { return null; }
};

export async function createMission(env, userId, body, idempotencyKey) {
  const validated = validateMissionRequest(body);
  if (!validated.ok) return { ok: false, status: 400, error: validated };
  const { title, input } = validated.value;
  const missionId = crypto.randomUUID();
  const stepId = crypto.randomUUID();
  const createdAt = now();
  const plan = createMissionPlan(title, input, stepId);
  const planJson = JSON.stringify(plan);
  const inputJson = JSON.stringify(input);

  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO missions (id,user_id,idempotency_key,title,goal,status,tool_id,input_json,plan_json,created_at,updated_at) VALUES (?,?,?,?,?,'planning',?,?,?,?,?)")
        .bind(missionId,userId,idempotencyKey,title,title,"math.calculate",inputJson,planJson,createdAt,createdAt),
      env.DB.prepare("INSERT INTO mission_steps (id,mission_id,step_order,tool_id,status,input_json,created_at,updated_at) VALUES (?,?,1,'math.calculate','pending',?,?,?)")
        .bind(stepId,missionId,inputJson,createdAt,createdAt),
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?, 'mission_created',NULL,'planning',?,?)")
        .bind(crypto.randomUUID(),missionId,JSON.stringify({planVersion:1}),createdAt)
    ]);
  } catch (error) {
    if (idempotencyKey) {
      const existing = await getMissionByIdempotencyKey(env,userId,idempotencyKey);
      if (existing && existing.title === title && JSON.stringify(existing.input) === JSON.stringify(input)) return { ok: true, status: 200, mission: existing, replayed: true };
      if (existing) return { ok: false, status: 409, error: { code: "IDEMPOTENCY_CONFLICT", message: "Cette clé d’idempotence a déjà été utilisée pour une autre mission." } };
    }
    throw error;
  }

  let currentStatus = "planning";
  try {
    const runningAt = now();
    await env.DB.batch([
      env.DB.prepare("UPDATE missions SET status='running',updated_at=? WHERE id=? AND user_id=? AND status='planning'").bind(runningAt,missionId,userId),
      env.DB.prepare("UPDATE mission_steps SET status='running',started_at=?,updated_at=? WHERE id=? AND mission_id=? AND status='pending'").bind(runningAt,runningAt,stepId,missionId),
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?, 'execution_started','planning','running','{}',?)").bind(crypto.randomUUID(),missionId,runningAt)
    ]);

    currentStatus = "running";
    const output = executeRegisteredTool("math.calculate",input);
    const verifyingAt = now();
    await env.DB.batch([
      env.DB.prepare("UPDATE missions SET status='verifying',updated_at=? WHERE id=? AND user_id=? AND status='running'").bind(verifyingAt,missionId,userId),
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?, 'verification_started','running','verifying','{}',?)").bind(crypto.randomUUID(),missionId,verifyingAt)
    ]);
    currentStatus = "verifying";
    const verification = verifyToolResult("math.calculate",input,output);
    const finishedAt = now();

    if (!verification.passed) {
      await markMissionFailed(env,userId,missionId,stepId,"VERIFICATION_FAILED",finishedAt,verification,"verifying");
      return { ok: false, status: 500, error: { code: "VERIFICATION_FAILED", message: "Le résultat n'a pas passé les contrôles." } };
    }

    await env.DB.batch([
      env.DB.prepare("UPDATE mission_steps SET status='completed',output_json=?,verification_json=?,completed_at=?,updated_at=? WHERE id=? AND mission_id=? AND status='running'")
        .bind(JSON.stringify(output),JSON.stringify(verification),finishedAt,finishedAt,stepId,missionId),
      env.DB.prepare("UPDATE missions SET status='completed',result_json=?,verification_json=?,completed_at=?,updated_at=? WHERE id=? AND user_id=? AND status='verifying'")
        .bind(JSON.stringify(output),JSON.stringify(verification),finishedAt,finishedAt,missionId,userId),
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?, 'mission_verified','verifying','completed',?,?)")
        .bind(crypto.randomUUID(),missionId,JSON.stringify({toolId:"math.calculate",verificationCode:verification.code}),finishedAt)
    ]);
    return { ok: true, status: 201, mission: await getMission(env,userId,missionId), replayed: false };
  } catch (error) {
    const failedAt = now();
    await markMissionFailed(env,userId,missionId,stepId,"TOOL_EXECUTION_FAILED",failedAt,{passed:false},currentStatus);
    throw error;
  }
}

async function markMissionFailed(env,userId,missionId,stepId,errorCode,at,verification,fromStatus) {
  await env.DB.batch([
    env.DB.prepare("UPDATE mission_steps SET status='failed',verification_json=?,completed_at=?,updated_at=? WHERE id=? AND mission_id=? AND status IN ('pending','running')")
      .bind(JSON.stringify(verification),at,at,stepId,missionId),
    env.DB.prepare("UPDATE missions SET status='failed',error_code=?,updated_at=? WHERE id=? AND user_id=? AND status IN ('planning','running','verifying')")
      .bind(errorCode,at,missionId,userId),
    env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?, 'mission_failed',?,'failed',?,?)")
      .bind(crypto.randomUUID(),missionId,fromStatus,JSON.stringify({errorCode}),at)
  ]);
}

async function getMissionByIdempotencyKey(env,userId,key) {
  const row = await env.DB.prepare("SELECT id FROM missions WHERE user_id=? AND idempotency_key=?").bind(userId,key).first();
  return row ? getMission(env,userId,row.id) : null;
}

export async function getMission(env,userId,missionId) {
  const row = await env.DB.prepare("SELECT id,title,goal,status,tool_id AS toolId,input_json AS inputJson,plan_json AS planJson,result_json AS resultJson,verification_json AS verificationJson,error_code AS errorCode,created_at AS createdAt,updated_at AS updatedAt,completed_at AS completedAt FROM missions WHERE id=? AND user_id=?").bind(missionId,userId).first();
  if (!row) return null;
  const steps = await env.DB.prepare("SELECT id,step_order AS stepOrder,tool_id AS toolId,status,input_json AS inputJson,output_json AS outputJson,verification_json AS verificationJson,started_at AS startedAt,completed_at AS completedAt FROM mission_steps WHERE mission_id=? ORDER BY step_order").bind(missionId).all();
  const events = await env.DB.prepare("SELECT event_type AS type,from_status AS fromStatus,to_status AS toStatus,details_json AS detailsJson,created_at AS createdAt FROM mission_events WHERE mission_id=? ORDER BY created_at,id").bind(missionId).all();
  return {
    id: row.id, title: row.title, goal: row.goal, status: row.status, toolId: row.toolId,
    input: parseJson(row.inputJson), plan: parseJson(row.planJson), result: parseJson(row.resultJson),
    verification: parseJson(row.verificationJson), errorCode: row.errorCode,
    createdAt: row.createdAt, updatedAt: row.updatedAt, completedAt: row.completedAt,
    steps: (steps.results || []).map(step => ({
      id: step.id, order: step.stepOrder, toolId: step.toolId, status: step.status,
      input: parseJson(step.inputJson), output: parseJson(step.outputJson),
      verification: parseJson(step.verificationJson), startedAt: step.startedAt, completedAt: step.completedAt
    })),
    events: (events.results || []).map(event => ({
      type: event.type, fromStatus: event.fromStatus, toStatus: event.toStatus,
      details: parseJson(event.detailsJson), createdAt: event.createdAt
    }))
  };
}

export async function listMissions(env,userId) {
  const rows = await env.DB.prepare("SELECT id,title,status,tool_id AS toolId,created_at AS createdAt,updated_at AS updatedAt,completed_at AS completedAt FROM missions WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(userId).all();
  return rows.results || [];
}
