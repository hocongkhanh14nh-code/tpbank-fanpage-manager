import test from "node:test";import assert from "node:assert/strict";
import {runFlexiblePublicQA} from "../scripts/flexible-advice-server.mjs";
import {now,request,records,candidate} from "../flexible-advice-fixture.mjs";
const apiKey="synthetic-key-only";
const fp=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(apiKey))),x=>x.toString(16).padStart(2,"0")).join("");
const evidence={plan:"free",globalZdr:true,noUpgrade:true,dedicatedKeyFingerprint:fp,observedAt:"2026-12-08T00:00:00Z",expiresAt:"2026-12-09T00:00:00Z"};
const authority={ownerVerified:true,previewQaVerified:true,customerEvent:false,releaseEnabled:false};
const requestId="12345678-1234-4234-8234-123456789012";
function harness({reply=candidate,change=false,fail=false}={}){
 const events=[];let loads=0;
 const repository={loadApprovedPublic:async()=>{events.push("load");loads++;return change&&loads>=2?[{...records[0],version:2},records[1]]:records}};
 const ledger={reserveFreeQA:async r=>{events.push("reserve");assert.equal(r.ceilingVnd,1000);return {ok:true}},completeAndHold:async r=>{events.push("complete");assert.equal(Object.hasOwn(r,"draft"),false);return {ok:true}},uncertain:async()=>{events.push("uncertain")},cancelUndispatched:async()=>{events.push("cancel");return {ok:true}}};
 const fetcher=async(url,o)=>{if(o.method==="GET"){events.push("probe");return new Response(JSON.stringify({data:[{id:"openai/gpt-oss-20b"}]}),{headers:{"content-type":"application/json"}})}events.push("infer");assert.equal(url,"https://api.groq.com/openai/v1/chat/completions");assert.equal(o.redirect,"error");assert.equal(o.credentials,"omit");const b=JSON.parse(o.body);assert.equal(b.model,"openai/gpt-oss-20b");assert.equal(Object.hasOwn(b,"tools"),false);assert.equal(b.messages[1].content.includes("customerText"),false);if(fail)throw Error("timeout");return new Response(JSON.stringify({model:b.model,choices:[{finish_reason:"stop",message:{content:JSON.stringify(reply)}}],usage:{prompt_tokens:200,completion_tokens:100}}),{headers:{"content-type":"application/json"}})};
 return {events,repository,ledger,fetcher};
}
const base={request,requestId,authority,evidence,apiKey,clock:()=>now};
test("free-only provider candidate validates sources and reserves before inference; output never dispatches",async()=>{
 const h=harness();const r=await runFlexiblePublicQA({...base,...h});
 assert.deepEqual(h.events,["load","probe","reserve","load","infer","load","complete"]);
 assert.equal(r.quality,"flexible_unverified_semantics");assert.equal(r.inferenceCalls,1);assert.equal(r.send,false);assert.equal(r.semanticVerified,false);assert.equal(r.reservedVnd,1000);
});
test("reject customer event or injected data before inference; changed source cancels before dispatch",async()=>{
 for(const patch of [{authority:{...authority,customerEvent:true}},{request:{...request,customerText:"private fixture"}}]){const h=harness();const r=await runFlexiblePublicQA({...base,...h,...patch});assert.equal(r.status,"HOLD");assert.equal(h.events.length,0)}
 const h=harness({change:true});const r=await runFlexiblePublicQA({...base,...h});assert.equal(r.reason,"source_or_attestation_changed");assert.deepEqual(h.events,["load","probe","reserve","load","cancel"]);
});
test("bad semantics structure falls back without calling again; uncertain provider charge remains held",async()=>{
 const h=harness({reply:{...candidate,conditions:[]}});const r=await runFlexiblePublicQA({...base,...h});assert.equal(r.quality,"approved_source_fallback");assert.equal(r.semanticVerified,false);assert.equal(h.events.filter(x=>x==="infer").length,1);
 const u=harness({fail:true});const f=await runFlexiblePublicQA({...base,...u});assert.equal(f.status,"HOLD");assert.equal(f.reservedVnd,1000);assert.equal(u.events.at(-1),"uncertain");assert.equal(u.events.filter(x=>x==="infer").length,1);
});
