import test from "node:test";
import assert from "node:assert/strict";
import { createMissionFromTask } from "../../backend/core/mission-service.mjs";
import { createMissionPlan } from "../../backend/core/mission-engine.mjs";

class FakeD1 {
  constructor() { this.missions = []; this.steps = []; this.events = []; }
  prepare(sql) {
    const db = this;
    return {
      sql,
      args: [],
      bind(...args) { this.args = args; return this; },
      async first() {
        const a = this.args;
        if (sql.includes("SELECT id FROM missions WHERE user_id=? AND idempotency_key=?")) {
          const row = db.missions.find(x => x.user_id === a[0] && x.idempotency_key === a[1]);
          return row ? {id:row.id} : null;
        }
        if (sql.includes("SELECT id,title,goal,status")) {
          const row = db.missions.find(x => x.id === a[0] && x.user_id === a[1]);
          return row ? {
            id:row.id,title:row.title,goal:row.goal,status:row.status,toolId:row.tool_id,
            inputJson:row.input_json,planJson:row.plan_json,resultJson:row.result_json,
            verificationJson:row.verification_json,errorCode:row.error_code,
            createdAt:row.created_at,updatedAt:row.updated_at,completedAt:row.completed_at
          } : null;
        }
        return null;
      },
      async all() {
        const a = this.args;
        if (sql.includes("FROM mission_steps")) return {results:db.steps.filter(x=>x.mission_id===a[0]).map(x=>({
          id:x.id,stepOrder:x.step_order,toolId:x.tool_id,status:x.status,inputJson:x.input_json,
          outputJson:x.output_json,verificationJson:x.verification_json,startedAt:x.started_at,completedAt:x.completed_at
        }))};
        if (sql.includes("FROM mission_events")) return {results:db.events.filter(x=>x.mission_id===a[0]).map(x=>({
          type:x.event_type,fromStatus:x.from_status,toStatus:x.to_status,detailsJson:x.details_json,createdAt:x.created_at
        }))};
        return {results:[]};
      }
    };
  }
  async batch(statements) {
    for (const statement of statements) {
      const sql=statement.sql, a=statement.args;
      if (sql.startsWith("INSERT INTO missions")) {
        if (this.missions.some(x=>x.user_id===a[1]&&x.idempotency_key===a[2])) throw new Error("UNIQUE constraint failed");
        this.missions.push({id:a[0],user_id:a[1],idempotency_key:a[2],title:a[3],goal:a[4],status:"planning",tool_id:a[5],input_json:a[6],plan_json:a[7],created_at:a[8],updated_at:a[9]});
      } else if (sql.startsWith("INSERT INTO mission_steps")) {
        this.steps.push({id:a[0],mission_id:a[1],step_order:a[2],tool_id:a[3],status:"pending",input_json:a[4],created_at:a[5],updated_at:a[6]});
      } else if (sql.startsWith("INSERT INTO mission_events")) {
        this.events.push({id:a[0],mission_id:a[1],event_type:sql.match(/'([^']+)'/)?.[1]||"event",from_status:sql.includes("NULL")?null:(sql.match(/,'([^']+)','([^']+)'/)||[])[1],to_status:null,details_json:a[a.length-2],created_at:a[a.length-1]});
      } else if (sql.startsWith("UPDATE missions SET status='running'")) {
        const x=this.missions.find(x=>x.id===a[4]); if(x){x.status="running";x.updated_at=a[0];x.lease_token=a[1];x.lease_expires_at=a[2];}
      } else if (sql.startsWith("UPDATE missions SET status='verifying'")) {
        const x=this.missions.find(x=>x.id===a[1]); if(x){x.status="verifying";x.updated_at=a[0];}
      } else if (sql.startsWith("UPDATE mission_steps SET status='running'")) {
        const x=this.steps.find(x=>x.id===a[3]); if(x){x.status="running";x.input_json=a[0];x.started_at=a[1];x.updated_at=a[2];}
      } else if (sql.startsWith("UPDATE mission_steps SET status='completed'")) {
        const x=this.steps.find(x=>x.id===a[4]); if(x){x.status="completed";x.output_json=a[0];x.verification_json=a[1];x.completed_at=a[2];}
      } else if (sql.startsWith("UPDATE missions SET status='completed'")) {
        const x=this.missions.find(x=>x.id===a[5]); if(x){x.status="completed";x.result_json=a[0];x.verification_json=a[1];x.completed_at=a[2];x.updated_at=a[3];x.lease_token=null;x.lease_expires_at=null;}
      }
    }
    return statements.map(()=>({meta:{changes:1}}));
  }
}

function providerFor(plan) {
  return { async generateText() { return {text:JSON.stringify(plan),provider:"mock",model:"test"}; } };
}

test("natural-language task is planned, persisted, executed and verified", async () => {
  const db=new FakeD1();
  const task="Calcule 12 multiplié par 8";
  const plan=createMissionPlan("Calculer 12 × 8",{operation:"multiply",left:12,right:8});
  const result=await createMissionFromTask({DB:db},"user-1",task,"task-001",providerFor(plan));
  assert.equal(result.ok,true);
  assert.equal(result.mission.goal,task);
  assert.equal(result.mission.status,"completed");
  assert.deepEqual(result.mission.result,{value:96});
  assert.equal(result.mission.verification.passed,true);
  assert.equal(result.mission.steps[0].status,"completed");
  assert.notEqual(result.mission.steps[0].id,"step-1");
  assert.equal(db.missions.length,1);
});

test("same idempotency key and same task replays the original mission", async () => {
  const db=new FakeD1(), task="Calcule 12 multiplié par 8";
  const plan=createMissionPlan("Calculer 12 × 8",{operation:"multiply",left:12,right:8});
  const env={DB:db};
  const first=await createMissionFromTask(env,"user-1",task,"same-key",providerFor(plan));
  const replay=await createMissionFromTask(env,"user-1",task,"same-key",{async generateText(){throw new Error("must not call provider for an idempotent replay");}});
  assert.equal(first.ok,true);
  assert.equal(replay.ok,true);
  assert.equal(replay.replayed,true);
  assert.equal(replay.mission.id,first.mission.id);
  assert.equal(db.missions.length,1);
});

test("same idempotency key with a different task returns conflict", async () => {
  const db=new FakeD1(), env={DB:db};
  const firstPlan=createMissionPlan("Calculer 12 × 8",{operation:"multiply",left:12,right:8});
  const secondPlan=createMissionPlan("Calculer 12 + 8",{operation:"add",left:12,right:8});
  await createMissionFromTask(env,"user-1","Calcule 12 fois 8","same-key",providerFor(firstPlan));
  const conflict=await createMissionFromTask(env,"user-1","Calcule 12 plus 8","same-key",providerFor(secondPlan));
  assert.equal(conflict.ok,false);
  assert.equal(conflict.status,409);
  assert.equal(conflict.error.code,"IDEMPOTENCY_CONFLICT");
  assert.equal(db.missions.length,1);
});

test("unsupported tasks are rejected before any mission is persisted", async () => {
  const db=new FakeD1();
  const result=await createMissionFromTask({DB:db},"user-1","Rédige un contrat", "unsupported",providerFor({version:1,objective:"Rédiger un contrat",strategy:"unsupported",steps:[]}));
  assert.equal(result.ok,false);
  assert.equal(result.status,422);
  assert.equal(db.missions.length,0);
});

test("provider failures return a service-unavailable result without persistence", async () => {
  const db=new FakeD1();
  const result=await createMissionFromTask({DB:db},"user-1","Calcule 12 + 8","provider-error",{async generateText(){throw new Error("provider down");}});
  assert.equal(result.ok,false);
  assert.equal(result.status,503);
  assert.equal(db.missions.length,0);
});

test("explains when a requested professional action is not supported yet", async () => {
  const db=new FakeD1();
  const unsupportedPlan={version:1,objective:"Rédiger un contrat",strategy:"Tentative de rédaction",steps:[
    {id:"step-1",order:1,toolId:"documents.create",input:{},expectedOutput:{value:"number"},verification:"Contrôler"}
  ]};
  const result=await createMissionFromTask({DB:db},"user-1","Rédige un contrat","unsupported-tool",providerFor(unsupportedPlan));
  assert.equal(result.ok,false);
  assert.equal(result.status,422);
  assert.equal(result.error.code,"TOOL_NOT_ALLOWED");
  assert.match(result.error.message,/calculs, l’analyse de texte, les brouillons de correspondance, les documents administratifs et les comptes rendus de réunion/);
  assert.equal(db.missions.length,0);
});


test("explains the single-step restriction for administrative documents and meeting minutes", async () => {
  const cases = [
    {
      code: "INVALID_ADMIN_DOCUMENT_PLAN",
      toolId: "secretariat.administrative-document.draft",
      input: { documentType: "administrative_note", title: "Note", purpose: "Informer" },
      message: /document administratif.*mission unique et isolée/
    },
    {
      code: "INVALID_MEETING_MINUTES_PLAN",
      toolId: "secretariat.meeting-minutes.draft",
      input: { meetingTitle: "Réunion", topics: ["Planning"] },
      message: /compte rendu.*mission unique et isolée/
    }
  ];
  for (const item of cases) {
    const db = new FakeD1();
    const plan = {
      version: 1,
      objective: "Préparer un document",
      strategy: "Le planner a proposé plusieurs étapes.",
      steps: [
        {
          id: "step-1", order: 1, toolId: item.toolId, input: item.input,
          expectedOutput: { status: "string" },
          verification: "Vérifier le brouillon."
        },
        {
          id: "step-2", order: 2, toolId: "math.calculate",
          input: { operation: "add", left: 1, right: 1 },
          expectedOutput: { value: "number" },
          verification: "Recalculer le résultat."
        }
      ]
    };
    const result = await createMissionFromTask(
      { DB: db }, "user-1", "Prépare le document", item.code, providerFor(plan)
    );
    assert.equal(result.ok, false);
    assert.equal(result.error.code, item.code);
    assert.match(result.error.message, item.message);
    assert.equal(db.missions.length, 0);
  }
});

test("explains malformed planner output without persisting a mission", async () => {
  const db=new FakeD1();
  const result=await createMissionFromTask({DB:db},"user-1","Calcule quelque chose","bad-plan",{async generateText(){return {text:"not json"};}});
  assert.equal(result.ok,false);
  assert.equal(result.status,422);
  assert.equal(result.error.code,"PLAN_NOT_JSON");
  assert.match(result.error.message,/plan au format JSON attendu/);
  assert.equal(db.missions.length,0);
});

test("executes a dependent two-step plan and persists both verified outputs", async () => {
  const db=new FakeD1(), task="Calcule (10 + 5) puis multiplie par 2";
  const plan={version:1,objective:"Calcul composé",strategy:"Deux calculs ordonnés",steps:[
    {id:"step-1",order:1,toolId:"math.calculate",input:{operation:"add",left:10,right:5},expectedOutput:{value:"number"},verification:"Recalculer"},
    {id:"step-2",order:2,toolId:"math.calculate",input:{operation:"multiply",left:{fromStep:"step-1"},right:2},expectedOutput:{value:"number"},verification:"Recalculer"}
  ]};
  const result=await createMissionFromTask({DB:db},"user-1",task,"multi-key",providerFor(plan));
  assert.equal(result.ok,true);
  assert.equal(result.mission.status,"completed");
  assert.deepEqual(result.mission.result,{value:30});
  assert.equal(result.mission.steps.length,2);
  assert.deepEqual(result.mission.steps.map(x=>x.status),["completed","completed"]);
  assert.deepEqual(result.mission.steps[1].input,{operation:"multiply",left:15,right:2});
});

test("mission transition events are guarded by the active lease", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../../backend/core/mission-service.mjs", import.meta.url), "utf8");
  const guardedEvents = [
    "execution_started", "step_started", "step_verified",
    "verification_started", "mission_verified", "mission_failed"
  ];
  for (const eventType of guardedEvents) {
    const statement = source.split("\n").find(line =>
      line.includes("INSERT INTO mission_events") && line.includes(eventType)
    );
    assert.ok(statement, `missing event insert for ${eventType}`);
    assert.match(statement, /INSERT INTO mission_events.*SELECT/);
    assert.match(statement, /lease_token=\?/);
  }
});

test("terminal mission events are inserted before releasing the lease", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../../backend/core/mission-service.mjs", import.meta.url), "utf8");
  const completedEvent = source.indexOf("'mission_verified'");
  const completedUpdate = source.indexOf("UPDATE missions SET status='completed'");
  const failedEvent = source.indexOf("'mission_failed'");
  const failedUpdate = source.indexOf("UPDATE missions SET status='failed'");
  assert.ok(completedEvent >= 0 && completedUpdate > completedEvent);
  assert.ok(failedEvent >= 0 && failedUpdate > failedEvent);
});

test("recovery claim and completion events require the recovery lease", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../../backend/core/mission-recovery.mjs", import.meta.url), "utf8");
  for (const eventType of ["mission_recovery_claimed", "mission_recovered"]) {
    const statement = source.split("\n").find(line =>
      line.includes("INSERT INTO mission_events") && line.includes(eventType)
    );
    assert.ok(statement, `missing recovery event insert for ${eventType}`);
    assert.match(statement, /INSERT INTO mission_events.*SELECT/);
    assert.match(statement, /lease_token=\?/);
  }
  assert.ok(source.indexOf("'mission_recovered'") < source.indexOf("UPDATE missions SET status='completed'"));
});


test("mission failure handling reports lease loss when the terminal update changes no row", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../../backend/core/mission-service.mjs", import.meta.url), "utf8");
  assert.match(source, /const results = await env\.DB\.batch\(\[/);
  assert.match(source, /return \{ missionUpdated: Boolean\(results\[3\]\?\.meta\?\.changes\) \}/);
  assert.match(source, /if \(!failure\.missionUpdated\) throw new Error\("MISSION_LEASE_LOST"\)/);
  assert.match(source, /status: 409, error: \{ code: "MISSION_LEASE_LOST"/);
});

test("recovery claim event is handled inside the recovery failure boundary", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../../backend/core/mission-recovery.mjs", import.meta.url), "utf8");
  const claimEvent = source.indexOf("const claimedEvent = await");
  const recoveryTry = source.indexOf("  try {", source.indexOf("export async function resumeMission"));
  const recoveryCatch = source.indexOf("  } catch (error) {", recoveryTry);
  assert.ok(claimEvent > recoveryTry && claimEvent < recoveryCatch);
  assert.match(source, /if \(!claimedEvent\.meta\?\.changes\) throw new Error\("MISSION_LEASE_LOST"\)/);
});

test("secretariat correspondence runs end-to-end, persists a verified draft and never sends it", async () => {
  const db = new FakeD1();
  const task = "Prépare un e-mail au service facturation pour demander un duplicata de facture.";
  const input = {
    senderName: "Camille Martin",
    recipientName: "Service facturation",
    purpose: "Demande de duplicata de facture",
    context: "La facture originale a été égarée.",
    requestedAction: "Merci de transmettre une copie.",
    tone: "formal"
  };
  const plan = {
    version: 1,
    objective: "Préparer un e-mail de demande de duplicata",
    strategy: "Rédiger un brouillon à partir des seuls faits fournis, puis le recomposer pour vérification.",
    steps: [{
      id: "step-1",
      order: 1,
      toolId: "secretariat.correspondence.draft",
      input,
      expectedOutput: {
        documentType: "string",
        status: "string",
        subject: "string",
        body: "string",
        missingFields: "array",
        warnings: "array",
        requiresHumanReview: "boolean",
        externalActionPerformed: "boolean"
      },
      verification: "Recomposer le brouillon depuis les faits fournis et comparer exactement."
    }]
  };

  const result = await createMissionFromTask(
    { DB: db }, "user-1", task, "secretariat-e2e", providerFor(plan)
  );

  assert.equal(result.ok, true);
  assert.equal(result.mission.status, "completed");
  assert.equal(result.mission.verification.passed, true);
  assert.equal(result.mission.steps.length, 1);
  assert.equal(result.mission.steps[0].status, "completed");
  assert.equal(result.mission.steps[0].verification.passed, true);
  assert.equal(result.mission.result.status, "draft");
  assert.equal(result.mission.result.requiresHumanReview, true);
  assert.equal(result.mission.result.externalActionPerformed, false);
  assert.match(result.mission.result.body, /La facture originale a été égarée/);
  assert.equal(db.missions.length, 1);
  assert.equal(db.steps.length, 1);
  assert.ok(db.events.some(event => event.event_type === "mission_verified"));
});

test("text analysis runs end-to-end, persists exact statistics and independently verifies them", async () => {
  const db = new FakeD1();
  const task = "Analyse ce texte : ERGAVO aide les professionnels. Les résultats doivent être vérifiés.";
  const input = { text: "ERGAVO aide les professionnels. Les résultats doivent être vérifiés." };
  const plan = {
    version: 1,
    objective: "Analyser un texte professionnel",
    strategy: "Calculer localement les statistiques puis les recalculer indépendamment.",
    steps: [{
      id: "step-1",
      order: 1,
      toolId: "text.analyze",
      input,
      expectedOutput: {
        words: "number",
        characters: "number",
        charactersWithoutWhitespace: "number",
        sentences: "number",
        paragraphs: "number",
        readingTimeMinutes: "number"
      },
      verification: "Recalculer chaque statistique à partir du texte original et comparer exactement."
    }]
  };

  const result = await createMissionFromTask(
    { DB: db }, "user-1", task, "text-analysis-e2e", providerFor(plan)
  );

  assert.equal(result.ok, true);
  assert.equal(result.mission.status, "completed");
  assert.equal(result.mission.verification.passed, true);
  assert.equal(result.mission.steps.length, 1);
  assert.equal(result.mission.steps[0].status, "completed");
  assert.equal(result.mission.steps[0].verification.passed, true);
  assert.deepEqual(result.mission.result, {
    words: 9,
    characters: 68,
    charactersWithoutWhitespace: 60,
    sentences: 2,
    paragraphs: 1,
    readingTimeMinutes: 1
  });
  assert.equal(db.missions.length, 1);
  assert.equal(db.steps.length, 1);
  assert.ok(db.events.some(event => event.event_type === "mission_verified"));
});


test("meeting minutes run end-to-end through the planner, persist a verified draft and never publish it", async () => {
  const db = new FakeD1();
  const task = "Prépare le compte rendu de la réunion hebdomadaire : Camille et Alex étaient présents. Le sujet était le planning du chantier. Décision : conserver le planning. Camille envoie le planning actualisé pour le 5 janvier.";
  const input = {
    meetingTitle: "Réunion hebdomadaire",
    meetingDate: "2026-12-30",
    attendees: ["Camille", "Alex"],
    topics: ["Planning du chantier"],
    decisions: ["Conserver le planning actuel"],
    actionItems: [{ task: "Envoyer le planning actualisé", owner: "Camille", dueDate: "2027-01-05" }]
  };
  const plan = {
    version: 1,
    objective: "Préparer le compte rendu de réunion",
    strategy: "Structurer les seuls faits fournis puis recalculer le brouillon pour le vérifier.",
    steps: [{
      id: "step-1",
      order: 1,
      toolId: "secretariat.meeting-minutes.draft",
      input,
      expectedOutput: {
        documentType: "string",
        status: "string",
        title: "string",
        body: "string",
        meeting: "object",
        missingFields: "array",
        warnings: "array",
        requiresHumanReview: "boolean",
        externalActionPerformed: "boolean"
      },
      verification: "Recomposer le compte rendu depuis les informations fournies et comparer exactement."
    }]
  };

  const result = await createMissionFromTask(
    { DB: db }, "user-1", task, "meeting-minutes-e2e", providerFor(plan)
  );

  assert.equal(result.ok, true);
  assert.equal(result.mission.status, "completed");
  assert.equal(result.mission.verification.passed, true);
  assert.equal(result.mission.steps.length, 1);
  assert.equal(result.mission.steps[0].verification.passed, true);
  assert.equal(result.mission.result.status, "draft");
  assert.equal(result.mission.result.requiresHumanReview, true);
  assert.equal(result.mission.result.externalActionPerformed, false);
  assert.match(result.mission.result.body, /Planning du chantier/);
  assert.match(result.mission.result.body, /Responsable : Camille/);
  assert.equal(db.missions.length, 1);
  assert.equal(db.steps.length, 1);
  assert.ok(db.events.some(event => event.event_type === "mission_verified"));
});


test("administrative document runs end-to-end, persists a verified draft and never sends it", async () => {
  const db = new FakeD1();
  const task = "Prépare une demande administrative de copie de dossier pour le service administratif.";
  const input = {
    documentType: "document_request",
    title: "Demande de copie de dossier",
    senderName: "Camille Martin",
    recipientName: "Service administratif",
    purpose: "Obtenir une copie du dossier",
    context: "Le dossier est nécessaire pour compléter une démarche.",
    facts: ["Le dossier concerne la période de novembre."],
    requestedAction: "Transmettre une copie numérique."
  };
  const plan = {
    version: 1,
    objective: "Préparer une demande administrative",
    strategy: "Structurer les informations fournies puis vérifier le brouillon indépendamment.",
    steps: [{
      id: "step-1", order: 1, toolId: "secretariat.administrative-document.draft", input,
      expectedOutput: {
        documentType: "string", status: "string", title: "string", body: "string",
        missingFields: "array", warnings: "array", requiresHumanReview: "boolean",
        externalActionPerformed: "boolean"
      },
      verification: "Recomposer le document depuis les faits fournis et comparer exactement."
    }]
  };
  const result = await createMissionFromTask(
    { DB: db }, "user-1", task, "administrative-document-e2e", providerFor(plan)
  );
  assert.equal(result.ok, true);
  assert.equal(result.mission.status, "completed");
  assert.equal(result.mission.verification.passed, true);
  assert.equal(result.mission.steps[0].verification.passed, true);
  assert.equal(result.mission.result.status, "draft");
  assert.equal(result.mission.result.requiresHumanReview, true);
  assert.equal(result.mission.result.externalActionPerformed, false);
  assert.match(result.mission.result.body, /période de novembre/);
  assert.equal(db.missions.length, 1);
  assert.equal(db.steps.length, 1);
  assert.ok(db.events.some(event => event.event_type === "mission_verified"));
});
