import test from "node:test";import assert from "node:assert/strict";
import {routeHybrid,buildPublicRequest,estimateCloudCeiling,hybridReleaseGate,MODELS} from "../hybrid-ai-policy.mjs";
import {benchmarkRequest,parsePrediction,runLocalBenchmark} from "../scripts/hybrid-local-benchmark.mjs";
const pub={mode:"synthetic",agent:"marketing",dataClass:"public_catalog",complexity:"routine",topic:"qr"};
const base={mode:"synthetic",agent:"care",dataClass:"customer_context",complexity:"deep"};
test("all 14 roles are routed conservatively",()=>{
 const roles=["director","analyst","planner","marketing","publisher","care","sales","compliance","monitor","auditor","rootcause","engineer","qa","security"];
 for(const agent of roles){const r=routeHybrid({...base,agent});assert.notEqual(r.status,"CLOUD_CANDIDATE");assert.equal(r.externalCalls,0);assert.equal(r.autoRelease,false);assert.equal(r.send,false);}
 assert.equal(routeHybrid(base).status,"SERVER_REVIEW");assert.equal(routeHybrid(base).model,"rules");assert.deepEqual(routeHybrid(base).optionalLocal,[MODELS.localPrimary,MODELS.localSecondary]);
 assert.equal(routeHybrid({...base,agent:"publisher"}).status,"DETERMINISTIC");
 assert.equal(routeHybrid({...base,agent:"marketing",dataClass:"public_catalog"}).model,MODELS.cloudDeep);
 assert.equal(routeHybrid({...base,mode:"live"}).status,"HOLD");
});
test("cloud payload constructed only from static enums, no sensitive or arbitrary properties",()=>{
 const p=buildPublicRequest(pub);assert.equal(p.model,MODELS.cloudPrimary);assert.equal(p.max_completion_tokens,512);
 for(const q of [{...pub,text:"private fixture"},{...pub,topic:"private fixture"},{...pub,agent:"care"},{...pub,dataClass:"customer_context"},{...pub,dataClass:"internal_technical"},{...pub,mode:"live"},{...pub,topic:"__proto__"},{...pub,[Symbol("hidden")]:"private fixture"},{...pub,agent:"engineer"}])assert.equal(buildPublicRequest(q),null);
 const e={...pub,agent:"engineer",topic:"software",complexity:"deep"};assert.equal(buildPublicRequest(e).model,MODELS.cloudDeep);
 assert.equal(hybridReleaseGate({approved:true}).allowed,false);
});
test("unknown or expired price never reserves",()=>{
 const now=Date.parse("2026-12-08T00:00:00Z");
 const q={provider:"groq",model:MODELS.cloudPrimary,inputVndPerMillion:5000,outputVndPerMillion:10000,bufferBps:12000,verifiedUntil:"2026-12-09T00:00:00Z",approved:true,retentionVerified:true,hardCapVerified:true,dedicatedKeyVerified:true};
 assert.equal(estimateCloudCeiling(pub,q,now),793);
 for(const p of [null,{...q,approved:false},{...q,verifiedUntil:"2026-12-07"},{...q,retentionVerified:false},{...q,inputVndPerMillion:0},{...q,model:MODELS.cloudDeep},{...q,hardCapVerified:false}])assert.equal(estimateCloudCeiling(pub,p,now),null);
});
test("benchmark excludes expected labels, refuses malformed output",()=>{
 const c={id:"M001",channel:"messenger",text:"Synthetic",expectedIntent:"greeting",expectedProduct:"none"};
 const r=benchmarkRequest(MODELS.localPrimary,c);assert.equal(r.stream,false);assert.equal(r.options.num_ctx,4096);assert.deepEqual(JSON.parse(r.messages[1].content),{channel:"messenger",text:"Synthetic"});
 for(const s of ['{"intent":"greeting","product":"none","extra":"private"}','{"intent":"bad","product":"none"}','not-json'])assert.equal(parsePrediction(s),null);
 assert.deepEqual(parsePrediction('{"intent":"greeting","product":"none"}'),{intent:"greeting",product:"none"});
 assert.throws(()=>benchmarkRequest("qwen3.5:cloud",c));
});
test("benchmark pinned model and failed cases hold; test transport only",async()=>{
 let calls=0;const digest="a".repeat(64);
 const request=async(path,payload)=>{if(path==="/api/tags")return {models:[{name:MODELS.localPrimary,digest,size:6600000000}]};if(path==="/api/version")return {version:"0.18.0"};calls++;assert.equal(payload.model,MODELS.localPrimary);return {done:true,model:MODELS.localPrimary,message:{content:'{"intent":"unknown","product":"none"}'}};};
 const r=await runLocalBenchmark({model:MODELS.localPrimary,expectedDigest:digest,request});assert.equal(calls,200);assert.equal(r.qualityGate,"HOLD");assert.equal(r.liveEnabled,false);assert.equal(r.cloudCalls,0);assert.equal(r.report.messenger.total,100);
 await assert.rejects(runLocalBenchmark({model:MODELS.localPrimary,expectedDigest:"b".repeat(64),request}),/local_model_not_verified/);
 const bad=await runLocalBenchmark({model:MODELS.localPrimary,expectedDigest:digest,request:async(path,p)=>path==="/api/chat"?{done:false}:request(path,p)});assert.equal(bad.failures,5);assert.equal(bad.qualityGate,"HOLD");
});
