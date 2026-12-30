import { composeCorrespondenceDraft } from "../skills/secretariat/correspondence.mjs";
import { composeMeetingMinutesDraft } from "../skills/secretariat/meeting-minutes.mjs";
import { composeAdministrativeDocumentDraft } from "../skills/secretariat/administrative-document.mjs";

const MAX_OPERAND = 1_000_000;
const MAX_ANALYSIS_CHARS = 20_000;
const OPERATIONS = new Set(["add", "subtract", "multiply", "divide"]);

function calculate(operation, left, right) {
  switch (operation) {
    case "add": return left + right;
    case "subtract": return left - right;
    case "multiply": return left * right;
    case "divide": return left / right;
    default: throw new Error("Unsupported operation");
  }
}

export function analyzeText(text) {
  if (typeof text !== "string" || !text.trim() || text.length > MAX_ANALYSIS_CHARS) {
    throw new Error("INVALID_TEXT_INPUT");
  }
  const words = text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || [];
  const sentences = text.split(/[.!?…]+(?:[”’"')\]]*)?(?:\s+|$)/u).filter(part => part.trim()).length;
  const paragraphs = text.trim().split(/\n\s*\n/u).filter(part => part.trim()).length;
  const characters = [...text].length;
  const charactersWithoutWhitespace = [...text].filter(char => !/\s/u.test(char)).length;
  return {
    words: words.length,
    characters,
    charactersWithoutWhitespace,
    sentences,
    paragraphs,
    readingTimeMinutes: Math.ceil(words.length / 200)
  };
}

export function validateMissionRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, code: "INVALID_REQUEST", message: "Corps de requête invalide." };
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 3 || title.length > 120) return { ok: false, code: "INVALID_TITLE", message: "Le titre doit contenir entre 3 et 120 caractères." };
  const input = body.input;
  if (!input || typeof input !== "object" || Array.isArray(input) || !OPERATIONS.has(input.operation) ||
      typeof input.left !== "number" || !Number.isFinite(input.left) || typeof input.right !== "number" || !Number.isFinite(input.right)) {
    return { ok: false, code: "INVALID_TOOL_INPUT", message: "Opération ou opérandes invalides." };
  }
  if (Math.abs(input.left) > MAX_OPERAND || Math.abs(input.right) > MAX_OPERAND) return { ok: false, code: "OPERAND_OUT_OF_RANGE", message: "Chaque opérande doit être compris entre -1 000 000 et 1 000 000." };
  if (input.operation === "divide" && input.right === 0) return { ok: false, code: "DIVISION_BY_ZERO", message: "La division par zéro est impossible." };
  const normalized = { operation: input.operation, left: input.left, right: input.right };
  if (!Number.isFinite(calculate(normalized.operation, normalized.left, normalized.right))) return { ok: false, code: "RESULT_OUT_OF_RANGE", message: "Le résultat dépasse les limites numériques autorisées." };
  return { ok: true, value: { title, input: normalized } };
}

export function createMissionPlan(title, input, stepId = "step-1") {
  return {
    version: 1, objective: title,
    strategy: "Exécuter des opérations arithmétiques autorisées dans l'ordre, puis contrôler indépendamment chaque résultat avant réutilisation.",
    steps: [{ id: stepId, order: 1, toolId: "math.calculate", input,
      expectedOutput: { value: "number" },
      verification: "Recalculer le résultat à partir des entrées résolues et comparer avec une tolérance numérique stricte." }]
  };
}

const toolRegistry = Object.freeze({
  "math.calculate": Object.freeze({
    version: 1, risk: "compute",
    execute(input) {
      const validation = validateMissionRequest({ title: "Calcul", input });
      if (!validation.ok) throw new Error(validation.code);
      return { value: calculate(input.operation, input.left, input.right) };
    }
  }),
  "secretariat.administrative-document.draft": Object.freeze({
    version: 1, risk: "compute",
    execute(input) {
      const result = composeAdministrativeDocumentDraft(input);
      if (!result.ok) throw new Error(result.code);
      return result.draft;
    }
  }),
  "secretariat.meeting-minutes.draft": Object.freeze({
    version: 1, risk: "compute",
    execute(input) {
      const result = composeMeetingMinutesDraft(input);
      if (!result.ok) throw new Error(result.code);
      return result.draft;
    }
  }),
  "secretariat.correspondence.draft": Object.freeze({
    version: 1, risk: "compute",
    execute(input) {
      const result = composeCorrespondenceDraft(input);
      if (!result.ok) throw new Error(result.code);
      return result.draft;
    }
  }),
  "text.analyze": Object.freeze({
    version: 1, risk: "read",
    execute(input) {
      if (!input || typeof input !== "object" || Object.keys(input).length !== 1 || typeof input.text !== "string") throw new Error("INVALID_TEXT_INPUT");
      return analyzeText(input.text);
    }
  })
});

/** Public, non-executable description of the tools currently available to missions. */
export function listRegisteredTools() {
  return [
    {
      id: "math.calculate",
      version: toolRegistry["math.calculate"].version,
      category: "calculation",
      risk: toolRegistry["math.calculate"].risk,
      description: "Effectue une opération arithmétique et permet de vérifier son résultat.",
      operations: [...OPERATIONS]
    },
    {
      id: "secretariat.administrative-document.draft",
      version: toolRegistry["secretariat.administrative-document.draft"].version,
      category: "secretariat",
      risk: toolRegistry["secretariat.administrative-document.draft"].risk,
      description: "Prépare un brouillon de document administratif à partir des informations fournies. Aucune diffusion externe.",
      requiresHumanReview: true
    },
    {
      id: "secretariat.meeting-minutes.draft",
      version: toolRegistry["secretariat.meeting-minutes.draft"].version,
      category: "secretariat",
      risk: toolRegistry["secretariat.meeting-minutes.draft"].risk,
      description: "Prépare un brouillon de compte rendu à partir des informations fournies. Aucune diffusion externe.",
      requiresHumanReview: true
    },
    {
      id: "secretariat.correspondence.draft",
      version: toolRegistry["secretariat.correspondence.draft"].version,
      category: "secretariat",
      risk: toolRegistry["secretariat.correspondence.draft"].risk,
      description: "Prépare un brouillon de courrier ou d’e-mail à partir des seuls faits fournis. Aucun envoi externe.",
      requiresHumanReview: true
    },
    {
      id: "text.analyze",
      version: toolRegistry["text.analyze"].version,
      category: "text",
      risk: toolRegistry["text.analyze"].risk,
      description: "Analyse localement un texte : mots, caractères, phrases, paragraphes et temps de lecture estimé.",
      maxCharacters: MAX_ANALYSIS_CHARS
    }
  ];
}

function isStepReference(value) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === 1 && typeof value.fromStep === "string" &&
    /^[A-Za-z0-9._:-]{1,128}$/.test(value.fromStep);
}

/** Resolve only references to earlier, completed and verified steps. */
export function resolveMissionStepInput(step, completedOutputs) {
  if (step.toolId === "secretariat.administrative-document.draft") {
    const result = composeAdministrativeDocumentDraft(step.input);
    if (!result.ok) throw new Error(result.code);
    return { ...step.input };
  }
  if (step.toolId === "secretariat.meeting-minutes.draft") {
    const result = composeMeetingMinutesDraft(step.input);
    if (!result.ok) throw new Error(result.code);
    return { ...step.input };
  }
  if (step.toolId === "secretariat.correspondence.draft") {
    const result = composeCorrespondenceDraft(step.input);
    if (!result.ok) throw new Error(result.code);
    return { ...step.input };
  }
  if (step.toolId === "text.analyze") {
    if (!step.input || typeof step.input.text !== "string" || Object.keys(step.input).length !== 1) throw new Error("INVALID_TEXT_INPUT");
    return { text: step.input.text };
  }
  if (step.toolId !== "math.calculate") throw new Error("TOOL_NOT_ALLOWED");
  const resolved = { operation: step.input.operation };
  for (const key of ["left", "right"]) {
    const value = step.input[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      resolved[key] = value;
      continue;
    }
    if (!isStepReference(value)) throw new Error("INVALID_STEP_REFERENCE");
    const prior = completedOutputs.get(value.fromStep);
    if (!prior || prior.verification?.passed !== true ||
        typeof prior.output?.value !== "number" || !Number.isFinite(prior.output.value)) {
      throw new Error("STEP_REFERENCE_NOT_VERIFIED");
    }
    resolved[key] = prior.output.value;
  }
  const validation = validateMissionRequest({ title: "Étape", input: resolved });
  if (!validation.ok) throw new Error(validation.code);
  return validation.value.input;
}

/**
 * Validate untrusted plans. References must point strictly backwards, preventing
 * unknown, forward and cyclic dependencies before anything is persisted or run.
 */
export function validateMissionPlan(plan) {
  const fail = code => ({ ok: false, code });
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) return fail("INVALID_PLAN");
  const planKeys = ["version", "objective", "strategy", "steps"];
  if (Object.keys(plan).length !== planKeys.length || Object.keys(plan).some(key => !planKeys.includes(key))) return fail("INVALID_PLAN_FIELDS");
  if (plan.version !== 1) return fail("UNSUPPORTED_PLAN_VERSION");
  if (typeof plan.objective !== "string" || plan.objective.trim().length < 3 || plan.objective.length > 120) return fail("INVALID_PLAN_OBJECTIVE");
  if (typeof plan.strategy !== "string" || !plan.strategy.trim() || plan.strategy.length > 1000) return fail("INVALID_PLAN_STRATEGY");
  if (!Array.isArray(plan.steps) || plan.steps.length < 1 || plan.steps.length > 10) return fail("INVALID_PLAN_STEPS");
  const ids = new Set();
  for (let index = 0; index < plan.steps.length; index += 1) {
    const step = plan.steps[index];
    if (!step || typeof step !== "object" || Array.isArray(step)) return fail("INVALID_PLAN_STEP");
    const stepKeys = ["id", "order", "toolId", "input", "expectedOutput", "verification"];
    if (Object.keys(step).length !== stepKeys.length || Object.keys(step).some(key => !stepKeys.includes(key))) return fail("INVALID_STEP_FIELDS");
    if (typeof step.id !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(step.id) || ids.has(step.id)) return fail("INVALID_STEP_ID");
    if (step.order !== index + 1) return fail("INVALID_STEP_ORDER");
    if (typeof step.toolId !== "string" || !Object.hasOwn(toolRegistry, step.toolId)) return fail("TOOL_NOT_ALLOWED");
    if (!step.input || typeof step.input !== "object" || Array.isArray(step.input)) return fail("INVALID_STEP_INPUT");
    if (step.toolId === "secretariat.administrative-document.draft") {
      if (index !== 0 || plan.steps.length !== 1) return fail("INVALID_ADMIN_DOCUMENT_PLAN");
      const result = composeAdministrativeDocumentDraft(step.input);
      if (!result.ok) return fail(result.code);
      const expectedKeys = ["documentType","status","title","body","missingFields","warnings","requiresHumanReview","externalActionPerformed"];
      const types = { documentType:"string", status:"string", title:"string", body:"string", missingFields:"array", warnings:"array", requiresHumanReview:"boolean", externalActionPerformed:"boolean" };
      if (!step.expectedOutput || typeof step.expectedOutput !== "object" || Object.keys(step.expectedOutput).length !== expectedKeys.length || expectedKeys.some(key => step.expectedOutput[key] !== types[key])) return fail("INVALID_EXPECTED_OUTPUT");
    } else if (step.toolId === "secretariat.meeting-minutes.draft") {
      if (index !== 0 || plan.steps.length !== 1) return fail("INVALID_MEETING_MINUTES_PLAN");
      const result = composeMeetingMinutesDraft(step.input);
      if (!result.ok) return fail(result.code);
      const expectedKeys = ["documentType","status","title","body","meeting","missingFields","warnings","requiresHumanReview","externalActionPerformed"];
      const types = { documentType:"string", status:"string", title:"string", body:"string", meeting:"object", missingFields:"array", warnings:"array", requiresHumanReview:"boolean", externalActionPerformed:"boolean" };
      if (!step.expectedOutput || typeof step.expectedOutput !== "object" || Object.keys(step.expectedOutput).length !== expectedKeys.length || expectedKeys.some(key => step.expectedOutput[key] !== types[key])) return fail("INVALID_EXPECTED_OUTPUT");
    } else if (step.toolId === "secretariat.correspondence.draft") {
      if (index !== 0 || plan.steps.length !== 1) return fail("INVALID_CORRESPONDENCE_PLAN");
      const result = composeCorrespondenceDraft(step.input);
      if (!result.ok) return fail(result.code);
      const expectedKeys = ["documentType","status","subject","body","missingFields","warnings","requiresHumanReview","externalActionPerformed"];
      if (!step.expectedOutput || typeof step.expectedOutput !== "object" || Object.keys(step.expectedOutput).length !== expectedKeys.length || expectedKeys.some(key => step.expectedOutput[key] !== (key === "missingFields" || key === "warnings" ? "array" : key === "requiresHumanReview" || key === "externalActionPerformed" ? "boolean" : "string"))) return fail("INVALID_EXPECTED_OUTPUT");
    } else if (step.toolId === "text.analyze") {
      if (index !== 0 || plan.steps.length !== 1 || Object.keys(step.input).length !== 1 || typeof step.input.text !== "string" || !step.input.text.trim() || step.input.text.length > MAX_ANALYSIS_CHARS) return fail("INVALID_TEXT_INPUT");
      const expectedKeys = ["words", "characters", "charactersWithoutWhitespace", "sentences", "paragraphs", "readingTimeMinutes"];
      if (!step.expectedOutput || typeof step.expectedOutput !== "object" || Object.keys(step.expectedOutput).length !== expectedKeys.length || expectedKeys.some(key => step.expectedOutput[key] !== "number")) return fail("INVALID_EXPECTED_OUTPUT");
    } else {
      const inputKeys = ["operation", "left", "right"];
      if (Object.keys(step.input).length !== inputKeys.length || Object.keys(step.input).some(key => !inputKeys.includes(key))) return fail("INVALID_STEP_INPUT_FIELDS");
      if (!OPERATIONS.has(step.input.operation)) return fail("INVALID_TOOL_INPUT");
      for (const key of ["left", "right"]) {
        const value = step.input[key];
        if (typeof value === "number" && Number.isFinite(value)) {
          if (Math.abs(value) > MAX_OPERAND) return fail("OPERAND_OUT_OF_RANGE");
        } else if (isStepReference(value)) {
          if (!ids.has(value.fromStep)) return fail("INVALID_STEP_REFERENCE");
        } else return fail("INVALID_STEP_INPUT");
      }
      if (step.input.operation === "divide" && typeof step.input.right === "number" && step.input.right === 0) return fail("DIVISION_BY_ZERO");
      if (!step.expectedOutput || typeof step.expectedOutput !== "object" || Object.keys(step.expectedOutput).length !== 1 || step.expectedOutput.value !== "number") return fail("INVALID_EXPECTED_OUTPUT");
    }
    if (typeof step.verification !== "string" || !step.verification.trim() || step.verification.length > 1000) return fail("INVALID_STEP_VERIFICATION");
    ids.add(step.id);
  }
  return { ok: true, value: plan };
}

export function executeRegisteredTool(toolId, input) {
  if (typeof toolId !== "string" || !Object.hasOwn(toolRegistry, toolId)) throw new Error("TOOL_NOT_ALLOWED");
  return toolRegistry[toolId].execute(input);
}

export function verifyToolResult(toolId, input, output) {
  if (toolId === "secretariat.administrative-document.draft") {
    const expected = composeAdministrativeDocumentDraft(input);
    if (!expected.ok) return { passed: false, code: "INPUT_ADMIN_DOCUMENT_INVALID", checks: ["input_validation"] };
    const keys = ["documentType","status","title","body","missingFields","warnings","requiresHumanReview","externalActionPerformed"];
    const schemaValid = output && typeof output === "object" && !Array.isArray(output) && Object.keys(output).length === keys.length && keys.every(key => Object.hasOwn(output,key));
    if (!schemaValid) return { passed: false, code: "OUTPUT_SCHEMA_INVALID", checks: ["output_schema"] };
    const passed = JSON.stringify(output) === JSON.stringify(expected.draft);
    return { passed, code: passed ? "VERIFIED" : "RESULT_MISMATCH", checks: ["output_schema","admin_document_recomputed_from_supplied_facts","exact_match"], expected: expected.draft, actual: output };
  }
  if (toolId === "secretariat.meeting-minutes.draft") {
    const expected = composeMeetingMinutesDraft(input);
    if (!expected.ok) return { passed: false, code: "INPUT_MEETING_MINUTES_INVALID", checks: ["input_validation"] };
    const keys = ["documentType","status","title","body","meeting","missingFields","warnings","requiresHumanReview","externalActionPerformed"];
    const schemaValid = output && typeof output === "object" && !Array.isArray(output) &&
      Object.keys(output).length === keys.length && keys.every(key => Object.hasOwn(output,key));
    if (!schemaValid) return { passed: false, code: "OUTPUT_SCHEMA_INVALID", checks: ["output_schema"] };
    const passed = JSON.stringify(output) === JSON.stringify(expected.draft);
    return { passed, code: passed ? "VERIFIED" : "RESULT_MISMATCH",
      checks: ["output_schema","minutes_recomputed_from_supplied_facts","exact_match"],
      expected: expected.draft, actual: output };
  }
  if (toolId === "secretariat.correspondence.draft") {
    const expected = composeCorrespondenceDraft(input);
    if (!expected.ok) return { passed: false, code: "INPUT_CORRESPONDENCE_INVALID", checks: ["input_validation"] };
    const actualKeys = ["documentType","status","subject","body","missingFields","warnings","requiresHumanReview","externalActionPerformed"];
    const schemaValid = output && typeof output === "object" && !Array.isArray(output) &&
      Object.keys(output).length === actualKeys.length && actualKeys.every(key => Object.hasOwn(output,key));
    if (!schemaValid) return { passed: false, code: "OUTPUT_SCHEMA_INVALID", checks: ["output_schema"] };
    const passed = JSON.stringify(output) === JSON.stringify(expected.draft);
    return { passed, code: passed ? "VERIFIED" : "RESULT_MISMATCH",
      checks: ["output_schema","draft_recomputed_from_supplied_facts","exact_match"],
      expected: expected.draft, actual: output };
  }
  if (toolId === "text.analyze") {
    let expected;
    try { expected = analyzeText(input?.text); } catch { return { passed: false, code: "INPUT_TEXT_INVALID", checks: ["input_validation"] }; }
    const keys = Object.keys(expected);
    const schemaValid = output && typeof output === "object" && !Array.isArray(output) &&
      Object.keys(output).length === keys.length && keys.every(key => Number.isInteger(output[key]) && output[key] >= 0);
    if (!schemaValid) return { passed: false, code: "OUTPUT_SCHEMA_INVALID", checks: ["output_schema"] };
    const passed = keys.every(key => output[key] === expected[key]);
    return { passed, code: passed ? "VERIFIED" : "RESULT_MISMATCH",
      checks: ["output_schema", "text_statistics_recomputed", "exact_match"], expected, actual: output };
  }
  if (toolId !== "math.calculate" || !output || typeof output.value !== "number" || !Number.isFinite(output.value)) {
    return { passed: false, code: "OUTPUT_SCHEMA_INVALID", checks: ["output_schema"] };
  }
  let expected;
  switch (input.operation) {
    case "add": expected = input.left + input.right; break;
    case "subtract": expected = input.left - input.right; break;
    case "multiply": expected = input.left * input.right; break;
    case "divide": expected = input.left / input.right; break;
    default: return { passed: false, code: "INPUT_OPERATION_INVALID", checks: ["input_operation"] };
  }
  const tolerance = 1e-10 * Math.max(1, Math.abs(expected));
  const passed = Number.isFinite(expected) && Math.abs(output.value - expected) <= tolerance;
  return { passed, code: passed ? "VERIFIED" : "RESULT_MISMATCH",
    checks: ["output_schema", "operation_recomputed", "numeric_tolerance"],
    expected, actual: output.value, tolerance };
}
