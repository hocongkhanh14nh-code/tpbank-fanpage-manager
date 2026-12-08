import test from "node:test";import assert from "node:assert/strict";
import {prepareFlexibleDraft,reviewFlexibleDraft,sourceFallback} from "../flexible-advice-policy.mjs";
import {now,request,records,candidate} from "../flexible-advice-fixture.mjs";
const prepare=()=>prepareFlexibleDraft(request,records,now);
const review=(x,r=records,t=now)=>reviewFlexibleDraft(JSON.stringify(x),prepare(),r,t);
test("flexible multi-source drafting preserves condition text and links evidence but does not claim semantic approval",()=>{
 const p=prepare();assert.ok(p);assert.equal(p.messages.length,2);assert.equal(p.messages[1].content.includes("approved_by"),false);assert.equal(p.messages[1].content.includes("sourceUrl"),false);
 const r=review(candidate);assert.equal(r.status,"REVIEW_REQUIRED");assert.equal(r.semanticVerified,false);assert.equal(r.send,false);assert.equal(r.autoRelease,false);
 assert.equal(r.quality,"flexible_unverified_semantics");assert.equal(r.claims[0].sourceExcerpts.length,2);for(const c of r.conditions)assert.ok(r.draft.includes(c.text));
});
test("all three roles use same public-only review contract",()=>{for(const task of ["customer_care","sales","compliance"])assert.ok(prepareFlexibleDraft({...request,task},records,now));});
test("missing caveats, missing facts, unsupported refs and fabricated rates are held",()=>{
 for(const c of [{...candidate,conditions:["qa-a:c"]},{...candidate,claims:[{text:"Nhận thanh toán.",refs:["qa-a:a"]}]},{...candidate,claims:[{text:"Nhận thanh toán.",refs:["qa-a:a","unknown"]}]},{...candidate,claims:[{text:"Cam kết miễn phí",refs:["qa-a:a","qa-b:b"]}]},{...candidate,claims:[{text:"Lãi suất 0%",refs:["qa-a:a","qa-b:b"]}]},{...candidate,claims:[{text:"Hãy gửi OTP",refs:["qa-a:a","qa-b:b"]}]},{...candidate,extra:"anything"}]){const r=review(c);assert.equal(r.status,"HOLD");assert.equal(r.send,false);assert.equal(Object.hasOwn(r,"draft"),false);}
});
test("source refs are not semantic proof, misleading paraphrase must still remain human review",()=>{
 const r=review({...candidate,claims:[{text:"Tài liệu nói rằng dịch vụ không hỗ trợ thanh toán quốc tế.",refs:["qa-a:a","qa-b:b"]}]});
 assert.equal(r.status,"REVIEW_REQUIRED");assert.equal(r.semanticVerified,false);assert.equal(r.send,false);
});
test("unapproved, expired, altered, private or foreign source blocks the draft and fallback",()=>{
 for(const patch of [{status:"pending"},{visibility:"private"},{hash:"c".repeat(64)},{version:2},{sourceUrl:"https://other.example/qa"},{facts:[{id:"a",kind:"fact",text:"Khác nội dung nguồn."},{id:"c",kind:"condition",text:"Cần đối chiếu điều kiện."}]}]){
  const rows=[{...records[0],...patch},records[1]];
  assert.equal(review(candidate,rows).status,"HOLD");assert.equal(sourceFallback(prepare(),rows,now).status,"HOLD");
 }
 assert.equal(review(candidate,records,Date.parse("2027-01-02")).status,"HOLD");
 assert.equal(prepareFlexibleDraft({...request,customerText:"fixture"},records,now),null);
 assert.equal(prepareFlexibleDraft({...request,mode:"live"},records,now),null);
 assert.equal(sourceFallback(prepare(),records,now).quality,"approved_source_fallback");
});
