import test from "node:test";import assert from "node:assert/strict";
import {runPublicCloudTask} from "../scripts/cloud-first-server.mjs";
import {cloudFirstCareReview} from "../supabase/functions/fanpage-webhook-v38/cloud-first-care.mjs";
const now=Date.parse("2026-12-08T00:00:00Z");
const task={mode:"synthetic",agent:"marketing",dataClass:"public_catalog",complexity:"routine",topic:"qr"};
const price={provider:"groq",model:"openai/gpt-oss-20b",inputVndPerMillion:5000,outputVndPerMillion:10000,bufferBps:12000,verifiedUntil:"2026-12-09T00:00:00Z",approved:true,retentionVerified:true,hardCapVerified:true,dedicatedKeyVerified:true};
const authority={enabled:true,scope:"independent_public_catalog",ownerVerified:true,releaseVerified:true};
const id="12345678-1234-4234-8234-123456789012";
function harness(){
 const events=[];
 const ledger={reserve:async(x)=>{events.push(["reserve",x.ceiling]);return {ok:true}},settle:async(x)=>{events.push(["settle",x.actualVnd]);return {ok:true}},uncertain:async()=>{events.push(["uncertain"]);return {ok:true}}};
 const fetcher=async(url,opts)=>{events.push(["fetch"]);assert.equal(url,"https://api.groq.com/openai/v1/chat/completions");assert.equal(opts.redirect,"error");assert.equal(opts.credentials,"omit");const body=JSON.parse(opts.body);assert.equal(body.model,"openai/gpt-oss-20b");assert.equal(body.max_completion_tokens,512);assert.equal(Object.hasOwn(body,"tools"),false);return new Response(JSON.stringify({model:body.model,choices:[{finish_reason:"stop",message:{content:"Đề xuất nội dung để kiểm duyệt."}}],usage:{prompt_tokens:100,completion_tokens:20}}),{headers:{"content-type":"application/json"}})};
 return {events,ledger,fetcher};
}
const base={task,price,authority,apiKey:"synthetic-key-only",requestId:id,now};
test("default disabled, rejects customer context, unknown fields and price before any reservation or fetch",async()=>{
 for(const patch of [{authority:null},{authority:{...authority,enabled:false}},{task:{...task,dataClass:"customer_context"}},{task:{...task,raw:"private fixture"}},{price:null},{requestId:"invalid"},{provider:"openai",primaryStatus:"uncertain",allowFallback:true}]){
  const h=harness();const r=await runPublicCloudTask({...base,...h,...patch});assert.equal(r.status,"HOLD");assert.equal(r.externalCalls,0);assert.equal(h.events.length,0);
 }
});
test("server transport reserves first then uses fixed provider body and settles",async()=>{const h=harness();const r=await runPublicCloudTask({...base,...h});assert.equal(r.status,"REVIEW_REQUIRED");assert.equal(r.send,false);assert.equal(r.autoRelease,false);assert.deepEqual(h.events.map(x=>x[0]),["reserve","fetch","settle"]);assert.equal(r.chargedVnd,1);});
test("timeout, redirect, bad usage or ambiguous settlement never retries or falls back",async()=>{
 for(const fetcher of [async()=>{throw Error("timeout")},async()=>new Response("",{status:302}),async()=>new Response(JSON.stringify({model:price.model,choices:[{finish_reason:"stop",message:{content:"draft"}}],usage:{prompt_tokens:10,completion_tokens:513}}),{headers:{"content-type":"application/json"}})]){
  const h=harness();let calls=0;const r=await runPublicCloudTask({...base,...h,fetcher:async(...x)=>{calls++;return fetcher(...x)}});assert.equal(calls,1);assert.equal(r.status,"HOLD");assert.equal(r.externalCalls,1);assert.deepEqual(h.events.map(x=>x[0]),["reserve","uncertain"]);
 }
});
const care={mode:"synthetic",channel:"messenger",text:"Xin chào",postText:"",contextVerified:true,humanTakeover:false,duplicate:false,ownEvent:false,consent:false};
test("customer routes always local review only, no customer text returned",()=>{
 for(const patch of [{text:"OTP 123456"},{text:"Không cần tư vấn nữa"},{text:"Tôi muốn khiếu nại"},{text:"Tôi muốn tư vấn vay mua ô tô",consent:true},{text:"TPBank có vay mua ô tô không?"},{mode:"live"},{humanTakeover:true},{channel:"comment",postText:"QR Vạn năng",text:"Quan tâm"},{channel:"comment",postText:"OTP 123456",text:"Quan tâm"}]){
 const r=cloudFirstCareReview({...care,...patch},[],now);assert.equal(r.externalCalls,0);assert.equal(r.send,false);assert.equal(r.handoff,false);assert.equal(r.reviewRequired,true);if(patch.text)assert.equal(JSON.stringify(r).includes(patch.text),false);
 }
 assert.equal(cloudFirstCareReview({...care,text:"Không cần tư vấn nữa"},[],now).action,"stop_sales");
 assert.equal(cloudFirstCareReview({...care,text:"OTP 123456"},[],now).reason,"sensitive_or_policy_review");
});

test("mixed courtesy and questions with apparent refusal stay review-only",()=>{
 const a=cloudFirstCareReview({...care,text:"Cảm ơn, nhờ tư vấn vay mua ô tô"},[],now);
 assert.equal(a.reason,"mixed_intent_review");assert.equal(a.send,false);assert.equal(a.handoff,false);
 const b=cloudFirstCareReview({...care,text:"Không cần đăng ký QR có được không"},[],now);
 assert.equal(b.reason,"ambiguous_refusal_review");assert.equal(b.send,false);assert.equal(b.externalCalls,0);
});
