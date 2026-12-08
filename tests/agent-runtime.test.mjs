import test from "node:test";
import assert from "node:assert/strict";
import {privacyGate,createRun,advance,runAll,newLedger,reserve,settle,releaseGate,planningProposal} from "../agent-runtime.mjs";
const marketing={mode:"synthetic",type:"marketing",product:"qr",reach:400,interactions:20,posts:4};
const care={mode:"synthetic",type:"care",channel:"messenger",intent:"consultation",product:"auto_loan",consent:true,contextVerified:true,knowledgeVerified:true,humanTakeover:false,confidence:95};
const incident={mode:"synthetic",type:"incident",kind:"code_regression",verification:"unknown",attempt:0};
test("Privacy gate accepts only closed synthetic schema",()=>{
 for(const bad of [{...marketing,raw:"customer"}, {...marketing,product:"some text"}, {...care,mode:"live"}, {...care,confidence:101}, {...incident,attempt:-1}, null, { ...care, customer_id:"synthetic"}])assert.equal(privacyGate(bad),null);
 assert.ok(privacyGate(marketing));assert.ok(privacyGate(care));assert.ok(privacyGate(incident));
});
test("stop is default and no work is executed",()=>{const r=createRun(marketing);assert.equal(r.status,"paused");assert.equal(advance(r),r);});
test("marketing workflow executes sequential stages and cannot publish",()=>{const r=runAll(marketing,{stop:false});assert.equal(r.status,"review_required");assert.deepEqual(r.tasks.map(t=>t.agent),["director","analyst","planner","marketing","compliance","publisher"]);assert.equal(r.tasks[1].result.engagementBps,500);assert.equal(r.tasks.at(-1).result.send,false);assert.equal(r.externalCalls,0);assert.equal(r.liveWrites,0);assert.equal(r.audit.length,6);});
test("care consent, decline, complaint and takeover policies",()=>{
 const r=runAll(care,{stop:false});assert.equal(r.tasks.at(-1).result.code,"rbo_handoff_candidate");assert.equal(r.tasks.at(-1).result.handoff,false);
 assert.equal(runAll({...care,consent:false},{stop:false}).tasks.at(-1).result.code,"no_handoff");
 assert.equal(runAll({...care,intent:"decline"},{stop:false}).tasks.at(-1).result.code,"stop_sales");
 for(const e of [{...care,intent:"complaint"},{...care,humanTakeover:true},{...care,contextVerified:false},{...care,confidence:79}])assert.equal(runAll(e,{stop:false}).tasks.at(-1).result.code,"service_review");
 assert.equal(runAll({...care,channel:"comment"},{stop:false}).externalCalls,0);
});
test("incident routes include independent engineering and QA; no fake proof",()=>{
 const r=runAll(incident,{stop:false});assert.ok(r.tasks.some(t=>t.agent==="engineer"&&!t.result.autoMerge));assert.ok(r.tasks.some(t=>t.agent==="qa"&&!t.result.passed));assert.ok(r.tasks.some(t=>t.agent==="rootcause"&&!t.result.confirmed));
 const p=runAll({...incident,kind:"privacy_risk"},{stop:false});assert.ok(p.tasks.some(t=>t.result.code==="isolate_candidate"&&!t.result.liveMutation));
});
test("budget reserve, uncertain, reconciliation, duplicate and hard cap",()=>{
 let l=newLedger();let r=reserve(l,"r-a",100000);assert.ok(r.ok);l=r.ledger;assert.equal(reserve(l,"r-a",1).ok,false);assert.equal(reserve(l,"r-b",50001).ok,false);
 l=settle(l,"r-a",0,"uncertain").ledger;assert.equal(reserve(l,"r-b",50001).ok,false);assert.equal(settle(l,"r-a",100001,"charged").ok,false);l=settle(l,"r-a",90000,"charged").ledger;assert.equal(l.spent,90000);assert.ok(reserve(l,"r-b",60000).ok);assert.equal(settle(l,"r-a",90000,"charged").ok,false);
});
test("never auto-release, even claimed approval",()=>assert.equal(releaseGate({approved:true,production:true}).allowed,false));

test("Planner ranks synthetic timing evidence, does not assume a fixed hour",()=>{
 const scores=[{day:1,hour:10,score:80},{day:1,hour:19,score:40},{day:2,hour:11,score:70},{day:3,hour:12,score:90},{day:4,hour:10,score:65},{day:5,hour:19,score:30},{day:6,hour:11,score:20}];
 const r=runAll({...marketing,timingScores:scores},{stop:false});
 assert.deepEqual(r.tasks[2].result.slots,[{day:3,hour:12},{day:1,hour:10},{day:2,hour:11},{day:4,hour:10}]);
 assert.equal(r.tasks[2].result.timingStatus,"experiment_only");
 assert.equal(runAll(marketing,{stop:false}).tasks[2].result.timingStatus,"insufficient_evidence");
 assert.equal(planningProposal(scores.slice(0,3)).slots.length,0);
 assert.equal(privacyGate({...marketing,timingScores:[...scores,scores[0]]}),null);
 assert.equal(privacyGate({...marketing,timingScores:[{day:1,hour:10,score:100,customer_id:"fixture"}]}),null);
 assert.equal(runAll({...marketing,interactions:500},{stop:false}).tasks[1].result.engagementBps,12500);
 assert.equal(runAll({...care,channel:"comment"},{stop:false}).tasks.at(-1).result.code,"no_handoff");
});
