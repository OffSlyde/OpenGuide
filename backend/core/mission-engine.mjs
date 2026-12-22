const MAX_OPERAND = 1_000_000;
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

export function validateMissionRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, code: "INVALID_REQUEST", message: "Corps de requête invalide." };
  }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 3 || title.length > 120) {
    return { ok: false, code: "INVALID_TITLE", message: "Le titre doit contenir entre 3 et 120 caractères." };
  }
  const input = body.input;
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      !OPERATIONS.has(input.operation) ||
      typeof input.left !== "number" || !Number.isFinite(input.left) ||
      typeof input.right !== "number" || !Number.isFinite(input.right)) {
    return { ok: false, code: "INVALID_TOOL_INPUT", message: "Opération ou opérandes invalides." };
  }
  if (Math.abs(input.left) > MAX_OPERAND || Math.abs(input.right) > MAX_OPERAND) {
    return { ok: false, code: "OPERAND_OUT_OF_RANGE", message: "Chaque opérande doit être compris entre -1 000 000 et 1 000 000." };
  }
  if (input.operation === "divide" && input.right === 0) {
    return { ok: false, code: "DIVISION_BY_ZERO", message: "La division par zéro est impossible." };
  }
  const normalized = { operation: input.operation, left: input.left, right: input.right };
  const expected = calculate(normalized.operation, normalized.left, normalized.right);
  if (!Number.isFinite(expected)) {
    return { ok: false, code: "RESULT_OUT_OF_RANGE", message: "Le résultat dépasse les limites numériques autorisées." };
  }
  return { ok: true, value: { title, input: normalized } };
}

export function createMissionPlan(title, input, stepId = "step-1") {
  return {
    version: 1,
    objective: title,
    strategy: "Exécuter une opération arithmétique validée avec l'outil serveur math.calculate, puis contrôler indépendamment le résultat.",
    steps: [{
      id: stepId,
      order: 1,
      toolId: "math.calculate",
      input,
      expectedOutput: { value: "number" },
      verification: "Recalculer le résultat à partir des entrées initiales et comparer avec une tolérance numérique stricte."
    }]
  };
}

const toolRegistry = Object.freeze({
  "math.calculate": Object.freeze({
    version: 1,
    risk: "compute",
    execute(input) {
      const validation = validateMissionRequest({ title: "Calcul", input });
      if (!validation.ok) throw new Error(validation.code);
      return { value: calculate(input.operation, input.left, input.right) };
    }
  })
});

/**
 * Validate model-produced or persisted plans as untrusted data.
 * This function never executes a tool; it only accepts registered IDs and validated inputs.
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
    ids.add(step.id);
    if (step.order !== index + 1) return fail("INVALID_STEP_ORDER");
    if (typeof step.toolId !== "string" || !Object.hasOwn(toolRegistry, step.toolId)) return fail("TOOL_NOT_ALLOWED");
    if (!step.input || typeof step.input !== "object" || Array.isArray(step.input)) return fail("INVALID_STEP_INPUT");
    const inputKeys = ["operation", "left", "right"];
    if (Object.keys(step.input).length !== inputKeys.length || Object.keys(step.input).some(key => !inputKeys.includes(key))) return fail("INVALID_STEP_INPUT_FIELDS");
    const validatedInput = validateMissionRequest({ title: "Plan valide", input: step.input });
    if (!validatedInput.ok) return fail(validatedInput.code);
    if (!step.expectedOutput || typeof step.expectedOutput !== "object" ||
        Object.keys(step.expectedOutput).length !== 1 || step.expectedOutput.value !== "number") return fail("INVALID_EXPECTED_OUTPUT");
    if (typeof step.verification !== "string" || !step.verification.trim() || step.verification.length > 1000) return fail("INVALID_STEP_VERIFICATION");
  }
  return { ok: true, value: plan };
}

export function executeRegisteredTool(toolId, input) {
  if (typeof toolId !== "string" || !Object.hasOwn(toolRegistry, toolId)) throw new Error("TOOL_NOT_ALLOWED");
  const tool = toolRegistry[toolId];
  if (!tool) throw new Error("TOOL_NOT_ALLOWED");
  return tool.execute(input);
}

export function verifyToolResult(toolId, input, output) {
  if (toolId !== "math.calculate" || !output || typeof output.value !== "number" || !Number.isFinite(output.value)) {
    return { passed: false, code: "OUTPUT_SCHEMA_INVALID", checks: ["output_schema"] };
  }
  // Deliberately separate from the tool dispatcher: verification recomputes from persisted inputs.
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
  return {
    passed,
    code: passed ? "VERIFIED" : "RESULT_MISMATCH",
    checks: ["output_schema", "operation_recomputed", "numeric_tolerance"],
    expected,
    actual: output.value,
    tolerance
  };
}
