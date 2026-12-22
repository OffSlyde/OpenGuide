import test from "node:test";
import assert from "node:assert/strict";
import {
  createMissionPlan,
  executeRegisteredTool,
  validateMissionRequest,
  verifyToolResult
} from "../../backend/core/mission-engine.mjs";

test("valide et planifie une mission de calcul", () => {
  const validated = validateMissionRequest({
    title: "Calculer un total",
    input: { operation: "add", left: 19.5, right: 2.5 }
  });
  assert.equal(validated.ok, true);
  const plan = createMissionPlan(validated.value.title, validated.value.input);
  assert.equal(plan.version, 1);
  assert.equal(plan.steps.length, 1);
  assert.equal(plan.steps[0].toolId, "math.calculate");
});

test("exécute les quatre opérations autorisées", () => {
  assert.deepEqual(executeRegisteredTool("math.calculate", {operation:"add",left:4,right:3}), {value:7});
  assert.deepEqual(executeRegisteredTool("math.calculate", {operation:"subtract",left:4,right:3}), {value:1});
  assert.deepEqual(executeRegisteredTool("math.calculate", {operation:"multiply",left:4,right:3}), {value:12});
  assert.deepEqual(executeRegisteredTool("math.calculate", {operation:"divide",left:12,right:3}), {value:4});
});

test("refuse les entrées invalides et les divisions par zéro", () => {
  assert.equal(validateMissionRequest({title:"x",input:{operation:"add",left:1,right:2}}).ok, false);
  assert.equal(validateMissionRequest({title:"Calcul valide",input:{operation:"power",left:2,right:3}}).ok, false);
  assert.equal(validateMissionRequest({title:"Division",input:{operation:"divide",left:1,right:0}}).error, undefined);
  const zero = validateMissionRequest({title:"Division",input:{operation:"divide",left:1,right:0}});
  assert.equal(zero.code, undefined);
  assert.equal(zero.ok, false);
  assert.equal(zero.code, "DIVISION_BY_ZERO");
  assert.equal(validateMissionRequest({title:"Calcul",input:{operation:"add",left:1_000_001,right:1}}).ok, false);
});

test("refuse les outils non enregistrés", () => {
  assert.throws(() => executeRegisteredTool("system.shell", {command:"whoami"}), /TOOL_NOT_ALLOWED/);
});

test("vérifie indépendamment le résultat et détecte une sortie altérée", () => {
  const input = {operation:"multiply",left:12,right:8};
  assert.equal(verifyToolResult("math.calculate",input,{value:96}).passed, true);
  const altered = verifyToolResult("math.calculate",input,{value:95});
  assert.equal(altered.passed, false);
  assert.equal(altered.code, "RESULT_MISMATCH");
  assert.equal(verifyToolResult("math.calculate",input,{value:"96"}).passed, false);
});
