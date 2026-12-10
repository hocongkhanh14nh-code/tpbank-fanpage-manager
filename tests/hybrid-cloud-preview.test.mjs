import test from "node:test";import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";import {join} from "node:path";import {tmpdir} from "node:os";
import {buildProviderCandidate,fallbackCandidate,estimateProviderCeiling} from "../hybrid-ai-policy.mjs";
import {simulateCloud} from "../scripts/hybrid-cloud-preview.mjs";
import {snapshot} from "../scripts/agent-preview-store.mjs";
const task={mode:"synthetic",agent:"marketing",dataClass:"public_catalog",complexity:"routine",topic:"qr"};
const now=Date.parse("2026-12-08T00:00:00Z");
const price={provider:"groq",model:"openai/gpt-oss-20b",inputVndPerMillion:5000,outputVndPerMillion:10000,bufferBps:12000,verifiedUntil:"2026-12-09T00:00:00Z",approved:true,retentionVerified:true,hardCapVerified:true,dedicatedKeyVerified:true};
const backup={...price,provider:"openai",model:"gpt-6-luna"};
test("fixed public API shapes, no keys or tools, retention setting and explicit fallback",()=>{
 const g=buildProviderCandidate(task,"groq");assert.equal(g.endpoint,"https://api.groq.com/openai/v1/chat/completions");assert.equal(g.body.model,"openai/gpt-oss-20b");
 const o=fallbackCandidate(task,"not_dispatched",true);assert.equal(o.body.store,false);assert.equal(o.body.model,"gpt-6-luna");assert.equal(o.endpoint,"https://api.openai.com/v1/responses");assert.equal(Object.hasOwn(o.body,"tools"),false);
 for(const s of ["uncertain","sent","timeout",null])assert.equal(fallbackCandidate(task,s,true),null);
 for(const e of [{...task,dataClass:"customer_context"},{...task,raw:"private fixture"},{...task,agent:"care"}])assert.equal(buildProviderCandidate(e,"openai"),null);
 assert.ok(estimateProviderCeiling(task,"openai",backup,now)>0);assert.equal(estimateProviderCeiling(task,"openai",price,now),null);
});
test("reserve first, unknown charge holds and blocks retry or fallback",async()=>{
 const directory=await mkdtemp(join(tmpdir(),"hybrid-cloud-"));
 try{
  const r=await simulateCloud({directory,id:"r-one",task,price,fixture:"timeout",now});assert.equal(r.reason,"uncertain_charge_no_retry");assert.equal(r.externalCalls,0);
  assert.equal((await snapshot(directory)).ledger.reservations["r-one"].state,"uncertain");
  assert.equal((await simulateCloud({directory,id:"r-one",task,price,now})).reason,"budget_or_duplicate");
  assert.equal((await simulateCloud({directory,id:"r-backup",task,provider:"openai",price:backup,primaryStatus:"uncertain",allowFallback:true,now})).reason,"fallback_not_authorized");
  const fail=await simulateCloud({directory,id:"r-two",task,price,fixture:"not_dispatched",now});assert.equal(fail.status,"NOT_DISPATCHED");assert.equal((await snapshot(directory)).ledger.reservations["r-two"].state,"cancelled");
  const next=await simulateCloud({directory,id:"r-three",task,provider:"openai",price:backup,primaryStatus:"not_dispatched",allowFallback:true,now});assert.equal(next.status,"REVIEW_REQUIRED");assert.equal(next.externalCalls,0);assert.equal(next.send,false);
  assert.equal((await simulateCloud({directory,id:"r-four",task:{...task,text:"private"},price,now})).reason,"provider_or_data_unverified");
 }finally{await rm(directory,{recursive:true,force:true})}
});
