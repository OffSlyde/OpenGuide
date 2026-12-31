import {
  createMissionPlan,
  executeRegisteredTool,
  resolveMissionStepInput,
  validateMissionPlan,
  validateMissionRequest,
  verifyToolResult
} from "./mission-engine.mjs";
import { generateMissionPlan } from "./mission-planner.mjs";

const now = () => new Date().toISOString();
const parseJson = value => {
  try { return JSON.parse(value); } catch { return null; }
};

function plannerErrorMessage(code) {
  const messages = {
    PLAN_NOT_JSON: "Le moteur n’a pas produit un plan au format JSON attendu.",
    PLAN_EMPTY: "Le moteur n’a renvoyé aucun contenu. Réessaie dans quelques instants.",
    PLAN_INCOMPLETE: "La réponse du moteur semble tronquée. Réessaie avec une consigne plus courte.",
    PLAN_TOO_LARGE: "La réponse du moteur dépasse la taille autorisée. Simplifie la demande.",
    INVALID_PROVIDER_OUTPUT: "La réponse du moteur est invalide. Réessaie dans quelques instants.",
    TOOL_NOT_ALLOWED: "Cette action n’est pas encore disponible dans ERGAVO. Les missions prennent en charge les calculs, l’analyse de texte, les brouillons de correspondance, les documents administratifs et les comptes rendus de réunion.",
    INVALID_ADMIN_DOCUMENT_PLAN: "La préparation d’un document administratif doit rester une mission unique et isolée.",
    INVALID_MEETING_MINUTES_PLAN: "La préparation d’un compte rendu doit rester une mission unique et isolée.",
    INVALID_CORRESPONDENCE_PLAN: "La préparation d’un courrier doit rester une mission unique et isolée.",
    UNSUPPORTED_FIELD: "Le brouillon contient un champ non pris en charge.",
    INVALID_STEP_REFERENCE: "Le plan contient une dépendance entre étapes qui ne peut pas être vérifiée.",
    DIVISION_BY_ZERO: "Le calcul demandé contient une division par zéro, qui est impossible.",
    OPERAND_OUT_OF_RANGE: "Une valeur du calcul dépasse la limite autorisée.",
    INVALID_TOOL_INPUT: "Les données nécessaires au calcul sont incomplètes ou invalides.",
    INVALID_TEXT_INPUT: "Le texte à analyser est vide, invalide ou dépasse la limite de 20 000 caractères.",
    UNSUPPORTED_PLAN_VERSION: "Le plan proposé utilise une version de format qui n’est pas prise en charge."
  };
  return messages[code] || "La demande n’a pas pu être transformée en un plan sûr et vérifiable. Essaie de la reformuler ou de la simplifier.";
}

export async function createMission(env, userId, body, idempotencyKey) {
  const validated = validateMissionRequest(body);
  if (!validated.ok) return { ok: false, status: 400, error: validated };
  const { title, input } = validated.value;
  return createMissionFromValidatedPlan(env, userId, {
    goal: title,
    plan: createMissionPlan(title, input)
  }, idempotencyKey, { compareInput: input });
}

export async function createTextAnalysisMission(env, userId, text, idempotencyKey) {
  if (typeof text !== "string" || !text.trim() || text.length > 20000) {
    return { ok: false, status: 400, error: { code: "INVALID_TEXT_INPUT", message: "Le texte doit contenir entre 1 et 20 000 caractères." } };
  }
  const input = { text };
  const title = "Analyse de texte";
  const plan = {
    version: 1,
    objective: title,
    strategy: "Analyser le texte localement, puis recalculer indépendamment les statistiques pour les vérifier.",
    steps: [{
      id: "text-analysis",
      order: 1,
      toolId: "text.analyze",
      input,
      expectedOutput: {
        words: "number", characters: "number", charactersWithoutWhitespace: "number",
        sentences: "number", paragraphs: "number", readingTimeMinutes: "number"
      },
      verification: "Recalculer indépendamment chaque statistique à partir du texte fourni."
    }]
  };
  return createMissionFromValidatedPlan(env, userId, { goal: title, plan }, idempotencyKey, { compareInput: input });
}

export async function createMissionFromTask(env, userId, task, idempotencyKey, provider) {
  if (typeof task !== "string" || !task.trim() || task.trim().length > 3000) {
    return { ok: false, status: 400, error: { code: "INVALID_TASK", message: "La consigne doit contenir entre 1 et 3 000 caractères." } };
  }
  const normalizedTask = task.trim();
  if (idempotencyKey) {
    const existing = await getMissionByIdempotencyKey(env,userId,idempotencyKey);
    if (existing) {
      if (existing.goal === normalizedTask) return { ok: true, status: 200, mission: existing, replayed: true };
      return { ok: false, status: 409, error: { code: "IDEMPOTENCY_CONFLICT", message: "Cette clé d’idempotence a déjà été utilisée pour une autre mission." } };
    }
  }
  let proposed;
  try {
    proposed = await generateMissionPlan(provider, task);
  } catch (error) {
    const providerError = typeof error?.message === "string" ? error.message : "";
    if (providerError === "MODEL_PROVIDER_HTTP_429") {
      return { ok: false, status: 429, error: { code: "AI_PROVIDER_RATE_LIMITED", message: "Le fournisseur IA a temporairement limité les demandes. Réessaie plus tard." } };
    }
    if (/^MODEL_PROVIDER_HTTP_5\d\d$/.test(providerError)) {
      return { ok: false, status: 503, error: { code: "AI_PROVIDER_UNAVAILABLE", message: "Le fournisseur IA est temporairement indisponible. Réessaie plus tard." } };
    }
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      return { ok: false, status: 504, error: { code: "AI_PROVIDER_TIMEOUT", message: "Le fournisseur IA n’a pas répondu dans le délai prévu. Réessaie plus tard." } };
    }
    if (/^MODEL_PROVIDER_(INVALID_JSON|INVALID_RESPONSE|RESPONSE_TOO_LARGE)$/.test(providerError)) {
      return { ok: false, status: 502, error: { code: "AI_PROVIDER_INVALID_RESPONSE", message: "La réponse du fournisseur IA n’a pas pu être validée." } };
    }
    return { ok: false, status: 503, error: { code: "PLANNER_UNAVAILABLE", message: "Le planificateur IA est momentanément indisponible." } };
  }
  if (!proposed.ok) {
    return {
      ok: false,
      status: 422,
      error: {
        code: proposed.code,
        message: plannerErrorMessage(proposed.code)
      }
    };
  }
  return createMissionFromValidatedPlan(env, userId, {
    goal: normalizedTask,
    plan: proposed.plan
  }, idempotencyKey);
}

async function createMissionFromValidatedPlan(env, userId, { goal, plan }, idempotencyKey, options = {}) {
  const checked = validateMissionPlan(plan);
  if (!checked.ok) {
    return { ok: false, status: 422, error: { code: checked.code || "UNSUPPORTED_PLAN_COMPLEXITY", message: "Le plan proposé n’est pas pris en charge." } };
  }

  const sourceSteps = checked.value.steps;
  const title = checked.value.objective.trim();
  const firstStep = sourceSteps[0];
  const missionId = crypto.randomUUID();
  const stepIds = new Map(sourceSteps.map(step => [step.id, crypto.randomUUID()]));
  const createdAt = now();
  const leaseToken = crypto.randomUUID();
  const leaseExpiresAt = new Date(Date.now() + 120_000).toISOString();
  const persistedSteps = sourceSteps.map(step => ({ ...step, id: stepIds.get(step.id) }));
  const persistedPlan = checked.value;
  const inputJson = JSON.stringify(firstStep.input);
  const planJson = JSON.stringify(persistedPlan);

  try {
    const statements = [
      env.DB.prepare("INSERT INTO missions (id,user_id,idempotency_key,title,goal,status,tool_id,input_json,plan_json,created_at,updated_at) VALUES (?,?,?,?,?,'planning',?,?,?,?,?)")
        .bind(missionId,userId,idempotencyKey,title,goal,firstStep.toolId,inputJson,planJson,createdAt,createdAt),
      ...persistedSteps.map((step,index) => env.DB.prepare("INSERT INTO mission_steps (id,mission_id,step_order,tool_id,status,input_json,created_at,updated_at) VALUES (?,?,?,?,'pending',?,?,?)")
        .bind(step.id,missionId,index+1,step.toolId,JSON.stringify(step.input),createdAt,createdAt)),
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) VALUES (?,?, 'mission_created',NULL,'planning',?,?)")
        .bind(crypto.randomUUID(),missionId,JSON.stringify({planVersion:1,stepCount:sourceSteps.length,planner: options.compareInput ? "deterministic" : "provider"}),createdAt)
    ];
    await env.DB.batch(statements);
  } catch (error) {
    if (idempotencyKey) {
      const existing = await getMissionByIdempotencyKey(env,userId,idempotencyKey);
      if (existing && existing.goal === goal &&
          (!options.compareInput || JSON.stringify(existing.input) === JSON.stringify(options.compareInput))) {
        return { ok: true, status: 200, mission: existing, replayed: true };
      }
      if (existing) return { ok: false, status: 409, error: { code: "IDEMPOTENCY_CONFLICT", message: "Cette clé d’idempotence a déjà été utilisée pour une autre mission." } };
    }
    throw error;
  }

  let currentStatus = "planning";
  let activeStepId = persistedSteps[0].id;
  try {
    const runningAt = now();
    const startedMission = await env.DB.batch([
      env.DB.prepare("UPDATE missions SET status='running',updated_at=?,lease_token=?,lease_expires_at=?,last_heartbeat_at=? WHERE id=? AND user_id=? AND status='planning'").bind(runningAt,leaseToken,leaseExpiresAt,runningAt,missionId,userId),
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,'execution_started','planning','running',?,? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND status='running' AND lease_token=?)")
        .bind(crypto.randomUUID(),missionId,JSON.stringify({stepCount:sourceSteps.length}),runningAt,missionId,userId,leaseToken)
    ]);
    if (!startedMission[0]?.meta?.changes) throw new Error("MISSION_LEASE_LOST");
    currentStatus = "running";

    const completedOutputs = new Map();
    let finalOutput = null;
    let finalVerification = null;
    for (let index = 0; index < sourceSteps.length; index += 1) {
      const step = sourceSteps[index];
      const persistedStepId = stepIds.get(step.id);
      activeStepId = persistedStepId;
      const resolvedInput = resolveMissionStepInput(step, completedOutputs);
      const startedAt = now();
      const startedStep = await env.DB.batch([
        env.DB.prepare("UPDATE mission_steps SET status='running',input_json=?,attempt_count=attempt_count+1,started_at=?,updated_at=? WHERE id=? AND mission_id=? AND status='pending' AND EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=?)")
          .bind(JSON.stringify(resolvedInput),startedAt,startedAt,persistedStepId,missionId,missionId,userId,leaseToken),
        env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,'step_started',NULL,'running',?,? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=?)")
          .bind(crypto.randomUUID(),missionId,JSON.stringify({stepId:step.id,order:index+1,toolId:step.toolId}),startedAt,missionId,userId,leaseToken)
      ]);
      if (!startedStep[0]?.meta?.changes) throw new Error("MISSION_LEASE_LOST");
      const output = executeRegisteredTool(step.toolId,resolvedInput);
      const verification = verifyToolResult(step.toolId,resolvedInput,output);
      const verifiedAt = now();
      if (!verification.passed) {
        const failure = await markMissionFailed(env,userId,missionId,persistedStepId,"VERIFICATION_FAILED",verifiedAt,verification,"running",leaseToken);
        if (!failure.missionUpdated) {
          return { ok: false, status: 409, error: { code: "MISSION_LEASE_LOST", message: "La mission a été reprise par un autre processus. Recharge son état." } };
        }
        return { ok: false, status: 500, error: { code: "VERIFICATION_FAILED", message: "Une étape n'a pas passé les contrôles." } };
      }
      const completedStep = await env.DB.batch([
        env.DB.prepare("UPDATE mission_steps SET status='completed',output_json=?,verification_json=?,completed_at=?,updated_at=? WHERE id=? AND mission_id=? AND status='running' AND EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=?)")
          .bind(JSON.stringify(output),JSON.stringify(verification),verifiedAt,verifiedAt,persistedStepId,missionId,missionId,userId,leaseToken),
        env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,'step_verified','running','completed',?,? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=?)")
          .bind(crypto.randomUUID(),missionId,JSON.stringify({stepId:step.id,verificationCode:verification.code}),verifiedAt,missionId,userId,leaseToken)
      ]);
      if (!completedStep[0]?.meta?.changes) throw new Error("MISSION_LEASE_LOST");
      completedOutputs.set(step.id,{output,verification});
      finalOutput = output;
      finalVerification = verification;
    }

    const verifyingAt = now();
    const verificationStart = await env.DB.batch([
      env.DB.prepare("UPDATE missions SET status='verifying',updated_at=? WHERE id=? AND user_id=? AND status='running' AND lease_token=?").bind(verifyingAt,missionId,userId,leaseToken),
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,'verification_started','running','verifying','{}',? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND status='verifying' AND lease_token=?)").bind(crypto.randomUUID(),missionId,verifyingAt,missionId,userId,leaseToken)
    ]);
    if (!verificationStart[0]?.meta?.changes) throw new Error("MISSION_LEASE_LOST");
    currentStatus = "verifying";
    const finishedAt = now();
    const finalized = await env.DB.batch([
      env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?,'mission_verified','verifying','completed',?,? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND status='verifying' AND lease_token=?)")
        .bind(crypto.randomUUID(),missionId,JSON.stringify({stepCount:sourceSteps.length,verificationCode:finalVerification.code}),finishedAt,missionId,userId,leaseToken),
      env.DB.prepare("UPDATE missions SET status='completed',result_json=?,verification_json=?,completed_at=?,updated_at=?,lease_token=NULL,lease_expires_at=NULL,last_heartbeat_at=? WHERE id=? AND user_id=? AND status='verifying' AND lease_token=?")
        .bind(JSON.stringify(finalOutput),JSON.stringify(finalVerification),finishedAt,finishedAt,finishedAt,missionId,userId,leaseToken)
    ]);
    if (!finalized[1]?.meta?.changes) throw new Error("MISSION_LEASE_LOST");
    return { ok: true, status: 201, mission: await getMission(env,userId,missionId), replayed: false };
  } catch (error) {
    const failedAt = now();
    const failure = await markMissionFailed(env,userId,missionId,activeStepId,error.message || "TOOL_EXECUTION_FAILED",failedAt,{passed:false},currentStatus,leaseToken);
    if (!failure.missionUpdated) throw new Error("MISSION_LEASE_LOST");
    throw error;
  }
}

async function markMissionFailed(env,userId,missionId,stepId,errorCode,at,verification,fromStatus,leaseToken) {
  const results = await env.DB.batch([
    env.DB.prepare("UPDATE mission_steps SET status='skipped',updated_at=? WHERE mission_id=? AND status='pending' AND id<>? AND EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=?)").bind(at,missionId,stepId,missionId,userId,leaseToken),
    env.DB.prepare("UPDATE mission_steps SET status='failed',verification_json=?,completed_at=?,updated_at=? WHERE id=? AND mission_id=? AND status IN ('pending','running') AND EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND lease_token=?)").bind(JSON.stringify(verification),at,at,stepId,missionId,missionId,userId,leaseToken),
    env.DB.prepare("INSERT INTO mission_events (id,mission_id,event_type,from_status,to_status,details_json,created_at) SELECT ?,?, 'mission_failed',?,'failed',?,? WHERE EXISTS (SELECT 1 FROM missions WHERE id=? AND user_id=? AND status IN ('planning','running','verifying') AND lease_token=?)").bind(crypto.randomUUID(),missionId,fromStatus,JSON.stringify({errorCode}),at,missionId,userId,leaseToken),
    env.DB.prepare("UPDATE missions SET status='failed',error_code=?,updated_at=?,lease_token=NULL,lease_expires_at=NULL,last_heartbeat_at=? WHERE id=? AND user_id=? AND status IN ('planning','running','verifying') AND lease_token=?").bind(errorCode,at,at,missionId,userId,leaseToken)
  ]);
  return { missionUpdated: Boolean(results[3]?.meta?.changes) };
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
