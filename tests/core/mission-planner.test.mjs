import test from "node:test";
import assert from "node:assert/strict";
import { generateMissionPlan } from "../../backend/core/mission-planner.mjs";
import { createMissionPlan } from "../../backend/core/mission-engine.mjs";

const validPlan = createMissionPlan("Calculer un total", {operation:"add",left:10,right:5});

function providerReturning(text) {
  let request;
  return {
    provider: {
      supportsJsonMode: true,
      async generateText(value) { request = value; return {text,provider:"test",model:"test-model"}; }
    },
    getRequest: () => request
  };
}

test("generates and validates a structured plan through the provider contract", async () => {
  const mock = providerReturning(JSON.stringify(validPlan));
  const result = await generateMissionPlan(mock.provider, "Calcule 10 + 5");
  assert.equal(result.ok, true);
  assert.deepEqual(result.plan, validPlan);
  assert.equal(result.provider.id, "test");
  assert.equal(mock.getRequest().temperature, 0);
  assert.deepEqual(mock.getRequest().responseFormat, { type: "json_object" });
  assert.equal(mock.getRequest().maxTokens, 1200);
  assert.match(mock.getRequest().system, /Do not claim to have executed anything/);
});

test("rejects malformed JSON and markdown-wrapped output", async () => {
  assert.equal((await generateMissionPlan(providerReturning("not json").provider, "Calcule 10 + 5")).code, "PLAN_NOT_JSON");
  assert.equal((await generateMissionPlan(providerReturning("```json\n{}\n```").provider, "Calcule 10 + 5")).code, "PLAN_NOT_JSON");
});

test("rejects unregistered tools and invalid arithmetic proposed by the model", async () => {
  const unknown = {...validPlan,steps:[{...validPlan.steps[0],toolId:"filesystem.write"}]};
  const divideByZero = {...validPlan,steps:[{...validPlan.steps[0],input:{operation:"divide",left:5,right:0}}]};
  assert.equal((await generateMissionPlan(providerReturning(JSON.stringify(unknown)).provider, "fait ceci")).code, "TOOL_NOT_ALLOWED");
  assert.equal((await generateMissionPlan(providerReturning(JSON.stringify(divideByZero)).provider, "fait ceci")).code, "DIVISION_BY_ZERO");
});

test("accepts validated multi-step plans with backward references", async () => {
  const multi = {...validPlan,steps:[validPlan.steps[0],{...validPlan.steps[0],id:"step-2",order:2}]};
  multi.steps[1].input={operation:"multiply",left:{fromStep:"step-1"},right:2};
  const result=await generateMissionPlan(providerReturning(JSON.stringify(multi)).provider,"fait ceci");
  assert.equal(result.ok,true);
  assert.equal(result.plan.steps.length,2);
});

test("rejects empty, oversized and missing provider inputs", async () => {
  assert.equal((await generateMissionPlan(null, "task")).code, "PROVIDER_REQUIRED");
  assert.equal((await generateMissionPlan({generateText(){}}, " ")).code, "INVALID_TASK");
  assert.equal((await generateMissionPlan({generateText(){}}, "x".repeat(3001))).code, "INVALID_TASK");
  assert.equal((await generateMissionPlan(providerReturning("x".repeat(12001)).provider, "task")).code, "PLAN_TOO_LARGE");
  assert.equal((await generateMissionPlan({async generateText() { return {}; }}, "task")).code, "INVALID_PROVIDER_OUTPUT");
});

test("does not execute or persist a plan", async () => {
  let called = 0;
  const provider = { async generateText() { called += 1; return {text:JSON.stringify(validPlan)}; } };
  const result = await generateMissionPlan(provider, "Calcule 10 + 5");
  assert.equal(result.ok, true);
  assert.equal(called, 1);
  assert.equal("execute" in result, false);
  assert.equal("missionId" in result, false);
});


test("accepts a single locally verified text analysis step", async () => {
  const text = "Bonjour le monde.";
  const plan = {
    version:1, objective:"Analyser un texte", strategy:"Calculer les statistiques sans service externe.",
    steps:[{id:"step-1",order:1,toolId:"text.analyze",input:{text},expectedOutput:{
      words:"number",characters:"number",charactersWithoutWhitespace:"number",sentences:"number",paragraphs:"number",readingTimeMinutes:"number"
    },verification:"Recalculer les statistiques."}]
  };
  const result = await generateMissionPlan(providerReturning(JSON.stringify(plan)).provider, "Analyse ce texte : "+text);
  assert.equal(result.ok,true);
  assert.equal(result.plan.steps[0].toolId,"text.analyze");
});


test("accepts a single secretariat correspondence draft plan", async () => {
  const plan = {
    version:1, objective:"Préparer un e-mail", strategy:"Créer un brouillon à partir des faits fournis.",
    steps:[{id:"step-1",order:1,toolId:"secretariat.correspondence.draft",
      input:{purpose:"Demander un duplicata",tone:"formal"},
      expectedOutput:{documentType:"string",status:"string",subject:"string",body:"string",missingFields:"array",warnings:"array",requiresHumanReview:"boolean",externalActionPerformed:"boolean"},
      verification:"Recomposer le brouillon depuis les faits fournis et comparer exactement."}]
  };
  const mock=providerReturning(JSON.stringify(plan));
  const result=await generateMissionPlan(mock.provider,"Prépare un e-mail pour demander un duplicata.");
  assert.equal(result.ok,true);
  assert.equal(result.plan.steps[0].toolId,"secretariat.correspondence.draft");
  assert.match(mock.getRequest().system,/never sends an email/i);
  assert.match(mock.getRequest().system,/exactly one secretariat\.correspondence\.draft step/i);
});


test("planner exposes the meeting-minutes and administrative-document tools with strict draft-only rules", async () => {
  const plan = {
    version:1, objective:"Préparer une demande administrative", strategy:"Structurer les informations fournies.",
    steps:[{
      id:"step-1",order:1,toolId:"secretariat.administrative-document.draft",
      input:{documentType:"document_request",title:"Demande de copie"},
      expectedOutput:{documentType:"string",status:"string",title:"string",body:"string",missingFields:"array",warnings:"array",requiresHumanReview:"boolean",externalActionPerformed:"boolean"},
      verification:"Recomposer le document et comparer exactement."
    }]
  };
  const mock=providerReturning(JSON.stringify(plan));
  const result=await generateMissionPlan(mock.provider,"Prépare une demande de copie de document.");
  assert.equal(result.ok,true);
  assert.equal(result.plan.steps[0].toolId,"secretariat.administrative-document.draft");
  assert.match(mock.getRequest().system,/secretariat\.administrative-document\.draft/);
  assert.match(mock.getRequest().system,/never invent/i);
  assert.match(mock.getRequest().system,/do not send or publish/i);
  assert.match(mock.getRequest().system,/secretariat\.meeting-minutes\.draft/);
});


test("planner does not request JSON mode from a provider that has not declared support", async () => {
  let received;
  const provider = { async generateText(request) { received=request; return {text:JSON.stringify(validPlan),provider:"test",model:"plain-json"}; } };
  const result = await generateMissionPlan(provider,"Calcule 10 + 5");
  assert.equal(result.ok,true);
  assert.equal("responseFormat" in received,false);
});
