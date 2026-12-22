import test from "node:test";
import assert from "node:assert/strict";
import { createResearchMission } from "../../backend/core/research-mission.mjs";
import { MOCK_RESEARCH_FIXTURES } from "../../backend/core/research-provider.mjs";

class ResearchD1 {
  constructor() { this.missions=[]; this.steps=[]; this.events=[]; }
  prepare(sql) {
    const db=this;
    return {
      sql,args:[],
      bind(...args){this.args=args;return this;},
      async first(){
        const a=this.args;
        if(sql.includes("SELECT id,goal FROM missions")) {
          const x=db.missions.find(x=>x.user_id===a[0]&&x.idempotency_key===a[1]);
          return x?{id:x.id,goal:x.goal}:null;
        }
        if(sql.includes("SELECT id,title,goal,status")) {
          const x=db.missions.find(x=>x.id===a[0]&&x.user_id===a[1]);
          return x?{id:x.id,title:x.title,goal:x.goal,status:x.status,toolId:x.tool_id,inputJson:x.input_json,planJson:x.plan_json,resultJson:x.result_json,verificationJson:x.verification_json,errorCode:x.error_code,createdAt:x.created_at,updatedAt:x.updated_at,completedAt:x.completed_at}:null;
        }
        return null;
      },
      async all(){
        const a=this.args;
        if(sql.includes("FROM mission_steps")) return {results:db.steps.filter(x=>x.mission_id===a[0]).map(x=>({id:x.id,stepOrder:x.step_order,toolId:x.tool_id,status:x.status,inputJson:x.input_json,outputJson:x.output_json,verificationJson:x.verification_json,startedAt:x.started_at,completedAt:x.completed_at}))};
        if(sql.includes("FROM mission_events")) return {results:db.events.filter(x=>x.mission_id===a[0]).map(x=>({type:x.event_type,fromStatus:x.from_status,toStatus:x.to_status,detailsJson:x.details_json,createdAt:x.created_at}))};
        return {results:[]};
      }
    };
  }
  async batch(statements){
    for(const s of statements){
      const a=s.args,sql=s.sql;
      if(sql.startsWith("INSERT INTO missions")){
        if(this.missions.some(x=>x.user_id===a[1]&&x.idempotency_key===a[2]))throw new Error("UNIQUE");
        this.missions.push({id:a[0],user_id:a[1],idempotency_key:a[2],title:a[3],goal:a[4],status:"planning",tool_id:a[5],input_json:a[6],plan_json:a[7],created_at:a[8],updated_at:a[9]});
      } else if(sql.startsWith("INSERT INTO mission_steps")){
        this.steps.push({id:a[0],mission_id:a[1],step_order:1,tool_id:"research.evidence",status:"pending",input_json:a[2],created_at:a[3],updated_at:a[4]});
      } else if(sql.startsWith("INSERT INTO mission_events")){
        this.events.push({id:a[0],mission_id:a[1],event_type:sql.match(/'([^']+)'/)?.[1]||"event",from_status:null,to_status:null,details_json:a[a.length-2],created_at:a[a.length-1]});
      } else if(sql.startsWith("UPDATE missions SET status='running'")){const x=this.missions.find(x=>x.id===a[1]);if(x)x.status="running";
      } else if(sql.startsWith("UPDATE mission_steps SET status='running'")){const x=this.steps.find(x=>x.id===a[2]);if(x)x.status="running";
      } else if(sql.startsWith("UPDATE missions SET status='verifying'")){const x=this.missions.find(x=>x.id===a[1]);if(x)x.status="verifying";
      } else if(sql.startsWith("UPDATE mission_steps SET status='completed'")){const x=this.steps.find(x=>x.id===a[4]);if(x){x.status="completed";x.output_json=a[0];x.verification_json=a[1];x.completed_at=a[2];}
      } else if(sql.startsWith("UPDATE missions SET status='completed'")){const x=this.missions.find(x=>x.id===a[4]);if(x){x.status="completed";x.result_json=a[0];x.verification_json=a[1];x.completed_at=a[2];x.updated_at=a[3];}}
    }
    return statements.map(()=>({meta:{changes:1}}));
  }
}
const q={version:1,text:"Intervalle de remplacement du liquide de frein",metier:"automotive",scope:{vehicle:"DemoCar 2020"},maxSources:5};
const provider=sources=>({async search(){return sources;}});
test("persists an evidence-linked research report in the mission lifecycle",async()=>{
 const db=new ResearchD1();
 const result=await createResearchMission({DB:db},"user-a",q,"research-1",provider([MOCK_RESEARCH_FIXTURES[0]]));
 assert.equal(result.ok,true);
 assert.equal(result.mission.status,"completed");
 assert.equal(result.mission.toolId,"research.evidence");
 assert.equal(result.mission.result.claims[0].evidence[0].sourceId,"fixture-maintenance-a");
 assert.equal(result.mission.verification.passed,true);
 assert.equal(db.missions.length,1);
});
test("preserves conflicting evidence and never silently chooses a value",async()=>{
 const db=new ResearchD1();
 const result=await createResearchMission({DB:db},"user-a",q,"research-conflict",provider(MOCK_RESEARCH_FIXTURES.slice(0,2)));
 assert.equal(result.ok,true);
 assert.equal(result.mission.result.status,"conflicting");
 assert.equal(result.mission.result.claims[0].evidence.length,2);
});
test("replays the same research mission without calling provider again",async()=>{
 const db=new ResearchD1();
 const first=await createResearchMission({DB:db},"user-a",q,"research-replay",provider([MOCK_RESEARCH_FIXTURES[0]]));
 const replay=await createResearchMission({DB:db},"user-a",q,"research-replay",{async search(){throw new Error("must not run");}});
 assert.equal(first.ok,true);assert.equal(replay.replayed,true);assert.equal(replay.mission.id,first.mission.id);assert.equal(db.missions.length,1);
});
test("same idempotency key with changed scope is rejected",async()=>{
 const db=new ResearchD1();
 const first=await createResearchMission({DB:db},"user-a",q,"scope-key",provider([MOCK_RESEARCH_FIXTURES[0]]));
 const changed={...q,scope:{vehicle:"OtherCar 2020"}};
 const replay=await createResearchMission({DB:db},"user-a",changed,"scope-key",provider([MOCK_RESEARCH_FIXTURES[0]]));
 assert.equal(first.ok,true);assert.equal(replay.ok,false);assert.equal(replay.status,409);assert.equal(replay.error.code,"IDEMPOTENCY_CONFLICT");assert.equal(db.missions.length,1);
});
test("isolates idempotency keys between accounts",async()=>{
 const db=new ResearchD1();
 const a=await createResearchMission({DB:db},"user-a",q,"same-key",provider([MOCK_RESEARCH_FIXTURES[0]]));
 const b=await createResearchMission({DB:db},"user-b",q,"same-key",provider([MOCK_RESEARCH_FIXTURES[0]]));
 assert.equal(a.ok,true);assert.equal(b.ok,true);assert.notEqual(a.mission.id,b.mission.id);
});
test("rejects malformed questions and handles provider failures without persistence",async()=>{
 const db=new ResearchD1();
 const invalid=await createResearchMission({DB:db},"user-a",{...q,maxSources:99},"bad",provider([]));
 const failed=await createResearchMission({DB:db},"user-a",q,"failed",{async search(){throw new Error("offline");}});
 assert.equal(invalid.status,400);assert.equal(failed.status,503);assert.equal(db.missions.length,0);
});
