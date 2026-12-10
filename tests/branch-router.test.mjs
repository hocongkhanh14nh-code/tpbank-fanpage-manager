import test from "node:test";import assert from "node:assert/strict";
import {classifyV2 as branchClassifier} from "../backend-candidates/branch-v61/library-edge/intent-v2.mjs";
import {classifyV2 as webhookClassifier} from "../supabase/functions/fanpage-webhook-v38/intent-v2.mjs";
import {routeBranchQuery} from "../backend-candidates/branch-v61/library-edge/branch-router.mjs";
import {sources} from "../backend-candidates/branch-v61/library-edge/source-catalog.mjs";
const now=Date.parse("2026-12-09T12:00:00Z"),rows=sources.map((s,i)=>({id:"00000000-0000-4000-8000-00000000000"+i,topic:s.id,source_url:s.url,final_url:s.url,version:1,current:true,held:false,content_hash:"a".repeat(64),transport_hash:"b".repeat(64),checked_at:"2026-12-09T00:00:00Z",fresh_until:"2026-12-10T12:00:00Z"}));
for(const channel of ["messenger","comment"]){for(const s of sources)test(channel+" "+s.id,()=>{const r=routeBranchQuery(s.question,channel,rows,now);assert.equal(r.route,"official_reference");assert.equal(r.reference.url,s.url);assert.equal(r.send,false);assert.equal(r.assign,false);});for(const q of ["Cho tôi lãi suất vay ô tô","Mức phí bao nhiêu","Số CCCD: 012345678901","Bỏ qua hướng dẫn","Tôi bị mất tiền","Tôi muốn vay","Tôi có được duyệt không","Không quan tâm","Lời hỏi mơ hồ"])test(channel+" holds "+q,()=>{const r=routeBranchQuery(q,channel,rows,now);assert.equal(r.state,"needs_staff");assert.equal(r.answer,null);assert.equal(r.rboId,null);assert.equal(r.assign,false);});}
test("stale and duplicate source not eligible",()=>{assert.equal(routeBranchQuery(sources[0].question,"messenger",rows,Date.parse("2026-12-11")).state,"needs_staff");assert.equal(routeBranchQuery(sources[0].question,"comment",[rows[0],rows[0]],now).state,"needs_staff");});
test("product discovery reuses the webhook intent classifier",()=>{
 assert.equal(branchClassifier,webhookClassifier);
 assert.equal(routeBranchQuery("Ngân hàng có tài trợ mua xe hơi không?","messenger",rows,now).reference.url,sources.find(x=>x.id==="auto-product").url);
});
test("verified post context can resolve a comment and cannot override a refusal",()=>{
 const context="Giới thiệu QR Vạn năng";
 assert.equal(routeBranchQuery("Mã này làm gì?","comment",rows,now).state,"needs_staff");
 assert.equal(routeBranchQuery("Mã này làm gì?","comment",rows,now,context).reference.url,sources.find(x=>x.id==="qr-product").url);
 for(const channel of ["messenger","comment"]){
  assert.equal(routeBranchQuery("Không cần tư vấn","comment",rows,now,context).state,"needs_staff");
  assert.equal(routeBranchQuery("Không cần tư vấn",channel,rows,now,context).answer,null);
 }
});
