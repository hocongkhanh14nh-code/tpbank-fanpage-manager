import test from "node:test";import assert from "node:assert/strict";
import {assessFreeOnly,freeOnlyFailure} from "../scripts/groq-free-readiness.mjs";
const apiKey="synthetic-key-for-test";
const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(apiKey))),x=>x.toString(16).padStart(2,"0")).join("");
const now=Date.parse("2026-12-08T14:30:00Z");
const evidence={plan:"free",globalZdr:true,noUpgrade:true,dedicatedKeyFingerprint:digest,observedAt:"2026-12-08T14:00:00Z",expiresAt:"2026-12-09T14:00:00Z"};
test("account evidence alone is never enough; mismatched key and stale attestations fail before network",async()=>{
 let calls=0;const fetcher=async()=>{calls++;throw Error("unexpected network")};
 for(const patch of [{evidence:null},{evidence:{...evidence,plan:"developer"}},{evidence:{...evidence,globalZdr:false}},{evidence:{...evidence,noUpgrade:false}},{evidence:{...evidence,expiresAt:"2026-12-10T14:00:00Z"}},{now:Date.parse("2026-12-10")},{apiKey:"wrong-synthetic-key"},{apiKey:""}]){
 const r=await assessFreeOnly({evidence,apiKey,now,fetcher,...patch});assert.equal(r.status,"HOLD");assert.equal(r.activationAllowed,false);}
 assert.equal(calls,0);
});
test("primary-only model entitlement can pass review while deep model stays unavailable",async()=>{
 let calls=0;
 const fetcher=async(url,opts)=>{calls++;assert.equal(url,"https://api.groq.com/openai/v1/models");assert.equal(opts.method,"GET");assert.equal(opts.body,undefined);return new Response(JSON.stringify({data:[{id:"openai/gpt-oss-20b"}]}),{headers:{"content-type":"application/json"}})};
 const r=await assessFreeOnly({evidence,apiKey,now,fetcher});assert.equal(calls,1);assert.equal(r.status,"REVIEW_REQUIRED");assert.equal(r.deepModelAvailable,false);assert.equal(r.paidFallback,false);assert.equal(r.activationAllowed,false);assert.equal(r.inferenceCalls,0);assert.equal(JSON.stringify(r).includes(apiKey),false);
});
test("rate limits stop, never upgrade or trigger paid fallback",()=>{for(const status of [429,401,403,500,undefined]){const r=freeOnlyFailure(status);assert.equal(r.retry,false);assert.equal(r.upgrade,false);assert.equal(r.paidFallback,false);assert.equal(r.activationAllowed,false);}});
