import test from "node:test";import assert from "node:assert/strict";
import {probeProvider} from "../scripts/provider-entitlement.mjs";
test("read-only entitlement, never interprets list as activation or account approval",async()=>{
 let calls=0;const fetcher=async(url,o)=>{calls++;assert.equal(url,"https://api.groq.com/openai/v1/models");assert.equal(o.method,"GET");assert.equal(o.redirect,"error");assert.equal(o.body,undefined);return new Response(JSON.stringify({data:[{id:"openai/gpt-oss-20b"},{id:"openai/gpt-oss-120b"},{id:"private-account-metadata"}]}),{headers:{"content-type":"application/json"}})};
 const r=await probeProvider({provider:"groq",apiKey:"synthetic-test-only",fetcher});assert.equal(calls,1);assert.equal(r.reason,"models_listed");assert.equal(r.activationAllowed,false);assert.equal(r.accountBillingVerified,false);assert.equal(r.retentionVerified,false);assert.equal(r.inferenceCalls,0);assert.equal(JSON.stringify(r).includes("private-account-metadata"),false);
});
test("missing keys, unknown provider and rejected response fail closed",async()=>{
 let calls=0;const fetcher=async()=>{calls++;return new Response("",{status:401})};
 for(const x of [{provider:"groq",apiKey:""},{provider:"https://bad.example",apiKey:"synthetic-test-only"}])assert.equal((await probeProvider({...x,fetcher})).activationAllowed,false);
 assert.equal(calls,0);assert.equal((await probeProvider({provider:"openai",apiKey:"synthetic-test-only",fetcher})).reason,"entitlement_unverified");assert.equal(calls,1);
});
