import test from "node:test";
import assert from "node:assert/strict";
import {
  createMissionPlan,
  executeRegisteredTool,
  validateMissionPlan,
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
  assert.equal(validateMissionPlan(plan).ok, true);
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
  const zero = validateMissionRequest({title:"Division",input:{operation:"divide",left:1,right:0}});
  assert.equal(zero.ok, false);
  assert.equal(zero.code, "DIVISION_BY_ZERO");
  assert.equal(validateMissionRequest({title:"Calcul",input:{operation:"add",left:1_000_001,right:1}}).ok, false);
});

test("refuse les outils non enregistrés", () => {
  assert.throws(() => executeRegisteredTool("system.shell", {command:"whoami"}), /TOOL_NOT_ALLOWED/);
  assert.throws(() => executeRegisteredTool("__proto__", {}), /TOOL_NOT_ALLOWED/);
});

test("vérifie indépendamment le résultat et détecte une sortie altérée", () => {
  const input = {operation:"multiply",left:12,right:8};
  assert.equal(verifyToolResult("math.calculate",input,{value:96}).passed, true);
  const altered = verifyToolResult("math.calculate",input,{value:95});
  assert.equal(altered.passed, false);
  assert.equal(altered.code, "RESULT_MISMATCH");
  assert.equal(verifyToolResult("math.calculate",input,{value:"96"}).passed, false);
});

test("accepts a well-formed plan but never executes it during validation", () => {
  const plan = createMissionPlan("Calcul de contrôle", {operation:"add",left:2,right:3});
  const result = validateMissionPlan(plan);
  assert.equal(result.ok, true);
  assert.equal(result.value, plan);
});

test("rejects unknown tools and unsafe step inputs in untrusted plans", () => {
  const base = createMissionPlan("Calcul de contrôle", {operation:"add",left:2,right:3});
  assert.equal(validateMissionPlan({...base,steps:[{...base.steps[0],toolId:"system.shell"}]}).code, "TOOL_NOT_ALLOWED");
  assert.equal(validateMissionPlan({...base,steps:[{...base.steps[0],input:{operation:"divide",left:1,right:0}}]}).code, "DIVISION_BY_ZERO");
});

test("rejects malformed, oversized, duplicate or reordered plans", () => {
  const base = createMissionPlan("Calcul de contrôle", {operation:"add",left:2,right:3});
  assert.equal(validateMissionPlan({...base,version:2}).code, "UNSUPPORTED_PLAN_VERSION");
  assert.equal(validateMissionPlan({...base,unexpected:"field"}).code, "INVALID_PLAN_FIELDS");
  assert.equal(validateMissionPlan({...base,steps:[{...base.steps[0],unexpected:"field"}]}).code, "INVALID_STEP_FIELDS");
  assert.equal(validateMissionPlan({...base,steps:[{...base.steps[0],input:{...base.steps[0].input,extra:true}}]}).code, "INVALID_STEP_INPUT_FIELDS");
  assert.equal(validateMissionPlan({...base,steps:[]}).code, "INVALID_PLAN_STEPS");
  assert.equal(validateMissionPlan({...base,steps:[{...base.steps[0],id:"bad id"}]}).code, "INVALID_STEP_ID");
  assert.equal(validateMissionPlan({...base,steps:[{...base.steps[0],expectedOutput:{value:"number",extra:true}}]}).code, "INVALID_EXPECTED_OUTPUT");
  const duplicate = {...base,steps:[base.steps[0],{...base.steps[0],order:2}]};
  assert.equal(validateMissionPlan(duplicate).code, "INVALID_STEP_ID");
  const reordered = {...base,steps:[{...base.steps[0],order:2}]};
  assert.equal(validateMissionPlan(reordered).code, "INVALID_STEP_ORDER");
});

test("validates backward-only step references and resolves verified outputs", async () => {
  const plan = {
    version:1, objective:"Calculer un total composé", strategy:"Calcul séquentiel sûr",
    steps:[
      {id:"step-1",order:1,toolId:"math.calculate",input:{operation:"add",left:10,right:5},expectedOutput:{value:"number"},verification:"Recalculer"},
      {id:"step-2",order:2,toolId:"math.calculate",input:{operation:"multiply",left:{fromStep:"step-1"},right:2},expectedOutput:{value:"number"},verification:"Recalculer"}
    ]
  };
  assert.equal(validateMissionPlan(plan).ok,true);
  const completed = new Map([["step-1",{output:{value:15},verification:{passed:true}}]]);
  const resolved = (await import("../../backend/core/mission-engine.mjs")).resolveMissionStepInput(plan.steps[1],completed);
  assert.deepEqual(resolved,{operation:"multiply",left:15,right:2});
});

test("rejects unknown, forward and malformed references", () => {
  const base = createMissionPlan("Calcul de contrôle",{operation:"add",left:2,right:3});
  const second = {...base.steps[0],id:"step-2",order:2,input:{operation:"add",left:{fromStep:"step-1"},right:1}};
  assert.equal(validateMissionPlan({...base,steps:[base.steps[0],{...second,input:{...second.input,left:{fromStep:"missing"}}}]}).code,"INVALID_STEP_REFERENCE");
  assert.equal(validateMissionPlan({...base,steps:[{...base.steps[0],input:{operation:"add",left:{fromStep:"step-2"},right:1}},second]}).code,"INVALID_STEP_REFERENCE");
  assert.equal(validateMissionPlan({...base,steps:[{...base.steps[0],input:{operation:"add",left:{fromStep:"step-1",extra:true},right:1}}]}).code,"INVALID_STEP_INPUT");
});

test("cannot resolve a reference until its predecessor has passed verification", async () => {
  const {resolveMissionStepInput}=await import("../../backend/core/mission-engine.mjs");
  const step={toolId:"math.calculate",input:{operation:"add",left:{fromStep:"step-1"},right:1}};
  assert.throws(()=>resolveMissionStepInput(step,new Map()),/STEP_REFERENCE_NOT_VERIFIED/);
  assert.throws(()=>resolveMissionStepInput(step,new Map([["step-1",{output:{value:2},verification:{passed:false}}]])),/STEP_REFERENCE_NOT_VERIFIED/);
});


test("analyse un texte Unicode localement et vérifie indépendamment toutes les statistiques", async () => {
  const { analyzeText, verifyToolResult, validateMissionPlan, executeRegisteredTool } = await import("../../backend/core/mission-engine.mjs");
  const text = "Bonjour l’été !\n\nDeuxième paragraphe.";
  const output = analyzeText(text);
  assert.deepEqual(output, {
    words: 4, characters: [...text].length,
    charactersWithoutWhitespace: [...text].filter(char => !/\s/u.test(char)).length,
    sentences: 2, paragraphs: 2, readingTimeMinutes: 1
  });
  assert.deepEqual(executeRegisteredTool("text.analyze", {text}), output);
  assert.equal(verifyToolResult("text.analyze", {text}, output).passed, true);
  assert.equal(verifyToolResult("text.analyze", {text}, {...output, words:99}).passed, false);
  const plan = {
    version:1, objective:"Analyser ce texte", strategy:"Calculer les statistiques localement.",
    steps:[{id:"step-1",order:1,toolId:"text.analyze",input:{text},expectedOutput:{
      words:"number",characters:"number",charactersWithoutWhitespace:"number",sentences:"number",paragraphs:"number",readingTimeMinutes:"number"
    },verification:"Recalculer indépendamment les statistiques."}]
  };
  assert.equal(validateMissionPlan(plan).ok,true);
  assert.equal(validateMissionPlan({...plan,steps:[{...plan.steps[0],input:{text:"x".repeat(20001)}}]}).code,"INVALID_TEXT_INPUT");
  assert.throws(()=>analyzeText("x".repeat(20001)),/INVALID_TEXT_INPUT/);
  assert.throws(()=>analyzeText("   "),/INVALID_TEXT_INPUT/);
});


test("runs and independently verifies a secretariat correspondence draft", () => {
  const input = {
    senderName: "Camille Martin",
    recipientName: "Service facturation",
    purpose: "Demande de duplicata de facture",
    context: "La facture originale a été égarée.",
    requestedAction: "Merci de transmettre une copie.",
    tone: "formal"
  };
  const output = executeRegisteredTool("secretariat.correspondence.draft", input);
  assert.equal(output.status, "draft");
  assert.equal(output.requiresHumanReview, true);
  assert.equal(output.externalActionPerformed, false);
  assert.match(output.body, /La facture originale a été égarée/);
  assert.equal(verifyToolResult("secretariat.correspondence.draft", input, output).passed, true);
  assert.equal(verifyToolResult("secretariat.correspondence.draft", input, {...output, body:"Texte altéré"}).code, "RESULT_MISMATCH");
});

test("validates only a single-step secretariat plan and rejects unknown fields", () => {
  const plan = {
    version:1, objective:"Préparer un e-mail", strategy:"Créer un brouillon à partir des faits fournis.",
    steps:[{id:"step-1",order:1,toolId:"secretariat.correspondence.draft",
      input:{purpose:"Demander un duplicata",tone:"formal"},
      expectedOutput:{documentType:"string",status:"string",subject:"string",body:"string",missingFields:"array",warnings:"array",requiresHumanReview:"boolean",externalActionPerformed:"boolean"},
      verification:"Recomposer le brouillon depuis les faits fournis et comparer exactement."}]
  };
  assert.equal(validateMissionPlan(plan).ok,true);
  assert.equal(validateMissionPlan({...plan,steps:[...plan.steps,{...plan.steps[0],id:"step-2",order:2}]}).code,"INVALID_CORRESPONDENCE_PLAN");
  assert.equal(validateMissionPlan({...plan,steps:[{...plan.steps[0],input:{purpose:"ok",unknown:"value"}}]}).code,"UNSUPPORTED_FIELD");
});


test("runs and independently verifies a secretariat meeting-minutes draft", async () => {
  const { listRegisteredTools, resolveMissionStepInput } = await import("../../backend/core/mission-engine.mjs");
  const input = {
    meetingTitle: "Réunion hebdomadaire",
    meetingDate: "2026-12-30",
    attendees: ["Camille", "Alex"],
    topics: ["Planning du chantier"],
    decisions: ["Conserver le planning actuel"],
    actionItems: [{ task: "Envoyer le planning actualisé", owner: "Camille", dueDate: "2027-01-05" }],
    nextMeeting: "2027-01-06"
  };
  const output = executeRegisteredTool("secretariat.meeting-minutes.draft", input);
  assert.equal(output.status, "draft");
  assert.equal(output.requiresHumanReview, true);
  assert.equal(output.externalActionPerformed, false);
  assert.match(output.body, /Planning du chantier/);
  assert.equal(verifyToolResult("secretariat.meeting-minutes.draft", input, output).passed, true);
  assert.equal(verifyToolResult("secretariat.meeting-minutes.draft", input, {...output, body:"Altéré"}).code, "RESULT_MISMATCH");
  assert.ok(listRegisteredTools().some(tool => tool.id === "secretariat.meeting-minutes.draft"));
  assert.deepEqual(resolveMissionStepInput({toolId:"secretariat.meeting-minutes.draft",input}, new Map()), input);
});

test("validates a single-step meeting-minutes plan and rejects unsafe variants", () => {
  const plan = {
    version:1, objective:"Préparer le compte rendu", strategy:"Structurer les informations fournies.",
    steps:[{
      id:"step-1",order:1,toolId:"secretariat.meeting-minutes.draft",
      input:{meetingTitle:"Réunion hebdomadaire",topics:["Planning"]},
      expectedOutput:{documentType:"string",status:"string",title:"string",body:"string",meeting:"object",missingFields:"array",warnings:"array",requiresHumanReview:"boolean",externalActionPerformed:"boolean"},
      verification:"Recomposer le compte rendu depuis les informations fournies et comparer exactement."
    }]
  };
  assert.equal(validateMissionPlan(plan).ok,true);
  assert.equal(validateMissionPlan({...plan,steps:[...plan.steps,{...plan.steps[0],id:"step-2",order:2}]}).code,"INVALID_MEETING_MINUTES_PLAN");
  assert.equal(validateMissionPlan({...plan,steps:[{...plan.steps[0],input:{meetingTitle:"Réunion",unexpected:true}}]}).code,"UNSUPPORTED_FIELD");
  assert.equal(validateMissionPlan({...plan,steps:[{...plan.steps[0],expectedOutput:{...plan.steps[0].expectedOutput,extra:"string"}}]}).code,"INVALID_EXPECTED_OUTPUT");
});


test("runs and independently verifies an administrative document draft", async () => {
  const { listRegisteredTools, resolveMissionStepInput } = await import("../../backend/core/mission-engine.mjs");
  const input = {
    documentType: "document_request", title: "Demande de copie",
    senderName: "Camille", recipientName: "Service administratif",
    purpose: "Obtenir une copie du dossier",
    facts: ["Le dossier concerne le mois de novembre."],
    requestedAction: "Transmettre une copie numérique."
  };
  const output = executeRegisteredTool("secretariat.administrative-document.draft", input);
  assert.equal(output.status, "draft");
  assert.equal(output.requiresHumanReview, true);
  assert.equal(output.externalActionPerformed, false);
  assert.match(output.body, /mois de novembre/);
  assert.equal(verifyToolResult("secretariat.administrative-document.draft", input, output).passed, true);
  assert.equal(verifyToolResult("secretariat.administrative-document.draft", input, {...output, body:"Altéré"}).code, "RESULT_MISMATCH");
  assert.ok(listRegisteredTools().some(tool => tool.id === "secretariat.administrative-document.draft"));
  assert.deepEqual(resolveMissionStepInput({toolId:"secretariat.administrative-document.draft",input}, new Map()), input);
});

test("validates a single-step administrative document plan and rejects unsafe variants", () => {
  const plan = {
    version:1, objective:"Préparer une demande administrative", strategy:"Structurer les faits fournis.",
    steps:[{
      id:"step-1",order:1,toolId:"secretariat.administrative-document.draft",
      input:{documentType:"document_request",title:"Demande de copie",facts:["Dossier de novembre"]},
      expectedOutput:{documentType:"string",status:"string",title:"string",body:"string",missingFields:"array",warnings:"array",requiresHumanReview:"boolean",externalActionPerformed:"boolean"},
      verification:"Recomposer le document depuis les faits fournis et comparer exactement."
    }]
  };
  assert.equal(validateMissionPlan(plan).ok,true);
  assert.equal(validateMissionPlan({...plan,steps:[...plan.steps,{...plan.steps[0],id:"step-2",order:2}]}).code,"INVALID_ADMIN_DOCUMENT_PLAN");
  assert.equal(validateMissionPlan({...plan,steps:[{...plan.steps[0],input:{documentType:"document_request",title:"Test",extra:true}}]}).code,"UNSUPPORTED_FIELD");
  assert.equal(validateMissionPlan({...plan,steps:[{...plan.steps[0],expectedOutput:{...plan.steps[0].expectedOutput,extra:"string"}}]}).code,"INVALID_EXPECTED_OUTPUT");
});
