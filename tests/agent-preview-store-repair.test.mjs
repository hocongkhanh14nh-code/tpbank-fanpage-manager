import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {reserveAtomic,settleAtomic,submitSynthetic,snapshot} from "../scripts/agent-preview-store.mjs";
import {proposeShellRepair,verifyShellCandidate} from "../scripts/agent-preview-repair.mjs";
test("serialized budget reservations across simultaneous workers and durable duplicate protection",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"agent-preview-"));
 try{
  const result=await Promise.all(Array.from({length:10},(_,i)=>reserveAtomic(dir,"r-"+i,30000)));
  assert.equal(result.filter(r=>r.ok).length,5);
  const s=await snapshot(dir);const ids=Object.keys(s.ledger.reservations);assert.equal(ids.length,5);
  assert.equal(await settleAtomic(dir,ids[0],0,"uncertain").then(r=>r.ok),true);
  assert.equal(await reserveAtomic(dir,"r-new",1).then(r=>r.ok),false);
  assert.equal(await settleAtomic(dir,ids[0],20000,"charged").then(r=>r.ok),true);
  assert.equal(await reserveAtomic(dir,"r-new",10000).then(r=>r.ok),true);
  const e={mode:"synthetic",type:"incident",kind:"privacy_risk",verification:"unknown",attempt:0};
  const runs=await Promise.all([submitSynthetic(dir,"run-a",e,false),submitSynthetic(dir,"run-a",e,false)]);
  assert.equal(runs.filter(x=>x.ok).length,1);assert.equal((await snapshot(dir)).runs.length,1);
  assert.equal((await submitSynthetic(dir,"run-b",{...e,text:"private"},false)).ok,false);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test("repair generates only allowlisted manifest patch, independently verified",()=>{
 const original='const SHELL = [\n  "./agent-command-ui.js",\n  "./agent-command-policy.mjs",\n];\n';
 const available=["agent-command-ui.js","agent-command-policy.mjs","agent-runtime.mjs","internal-publish-policy.mjs"];
 const p=proposeShellRepair(original,available);assert.equal(p.status,"candidate");assert.equal(p.autoMerge,false);
 assert.equal(verifyShellCandidate(original,p,available),true);
 assert.equal(verifyShellCandidate(original,{...p,candidate:p.candidate+"\nfetch('x');"},available),false);
 assert.equal(proposeShellRepair(original,[]).status,"hold");assert.equal(proposeShellRepair(p.candidate,available).status,"no_change");
 assert.equal(proposeShellRepair(original.replace("];",'  "./agent-command-ui.js",\n];'),available).status,"hold");
});
