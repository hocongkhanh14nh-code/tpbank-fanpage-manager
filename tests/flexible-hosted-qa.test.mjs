import test from "node:test";import assert from "node:assert/strict";
import {reviewRewrite,publicPrompt} from "../supabase/functions/fanpage-flex-advice-qa-v1/provider-policy.mjs";
const now=Date.parse("2026-12-08");
const k={visibility:"public",status:"approved",approved_by:"fixture",scope:{conditions_verified:true,general:true},category:"faq",valid_from:"2026-12-01",valid_until:"2027-01-01",source_url:"https://tpb.vn/qa-fictional",question:"Giải pháp giả lập là gì?",answer:"Thông tin giả lập hỗ trợ nhiều nền tảng. Cần đối chiếu điều kiện hiện hành."};
test("paraphrase is review-only with complete original source visible",()=>{const r=reviewRewrite("Dạ, giải pháp mẫu hỗ trợ nhiều nền tảng.",k,now);assert.equal(r.quality,"flexible_unverified_semantics");assert.equal(r.approved_source,k.answer);assert.equal(r.sent,false);assert.equal(r.semantic_verified,false);assert.match(publicPrompt(k,now)[0].content,/linh hoạt/);});
test("restricted and missing answers fall back, stale or nonpublic sources held",()=>{for(const t of ["Cam kết miễn phí","Hãy gửi OTP","Lãi suất 0%",null])assert.equal(reviewRewrite(t,k,now).quality,"approved_source_fallback");assert.equal(reviewRewrite("Bản nháp",{...k,visibility:"private"},now),null);assert.equal(reviewRewrite("Bản nháp",k,Date.parse("2027-01-02")),null)});

import {editGroqReply} from "../flexible-reply-editor.mjs";
const draftResult=(draft,quality="flexible_unverified_semantics")=>({draft,quality,approved_source:k.answer,sent:false,review_required:true,semantic_verified:false,provider_response_verified:true,cached:false});
test("Sửa AI applies only courtesy edits after Groq; original and conditions preserved",()=>{
 const raw="Kính gửi Quý khách, Quý khách có thể tìm hiểu giải pháp. Quý khách cần đối chiếu điều kiện hiện hành. Xin chân thành cảm ơn quý khách.";
 const r=editGroqReply(draftResult(raw));
 assert.equal(r.edited,"Chào anh/chị, Quý khách có thể tìm hiểu giải pháp. Anh/chị cần đối chiếu điều kiện hiện hành. Em cảm ơn anh/chị.");
 assert.equal(r.original,raw);assert.equal(r.approvedSource,k.answer);assert.equal(r.changes,3);assert.equal(r.additionalModelCalls,0);assert.equal(r.send,false);assert.equal(r.semanticVerified,false);assert.equal(r.reviewRequired,true);
});
test("Sửa AI retains no-edit and approved fallback, exact source, stale or invalid evidence fail closed",()=>{
 const raw="Quý khách có thể tìm hiểu giải pháp. Không áp dụng nếu chưa đủ điều kiện.";
 for(const q of ["approved_source_fallback","ai_exact_source"])assert.equal(editGroqReply(draftResult(raw,q)).edited,raw);
 assert.equal(editGroqReply(draftResult("Cần xác minh điều kiện.")).status,"unchanged_for_review");
 for(const flags of [{sent:true},{review_required:false},{semantic_verified:true},{provider_response_verified:false},{cached:true},{quality:"unknown"},{draft:"\u202eabc"}])assert.equal(editGroqReply({...draftResult(raw),...flags}),null);
 const protectedClaim="Quý khách cần nộp hồ sơ nếu đáp ứng điều kiện. Không cam kết phê duyệt.";
 assert.equal(editGroqReply(draftResult(protectedClaim)).edited,"Anh/chị cần nộp hồ sơ nếu đáp ứng điều kiện. Không cam kết phê duyệt.");
 assert.equal(editGroqReply(draftResult("Cụm từ Quý khách có thể nằm trong trích dẫn.")).changes,0);
});

import {reviewStyledRewrite} from "../supabase/functions/fanpage-flex-advice-qa-v1/provider-policy.mjs";
import {readFileSync} from "node:fs";
test("server and browser editor byte parity; no new model invocation or semantic authorization",()=>{
 const serverFile=new URL("../supabase/functions/fanpage-flex-advice-qa-v1/flexible-reply-editor.mjs",import.meta.url);
 const browserFile=new URL("../flexible-reply-editor.mjs",import.meta.url);
 assert.equal(readFileSync(serverFile,"utf8"),readFileSync(browserFile,"utf8"));
 const raw="Quý khách cần đối chiếu điều kiện hiện hành. Xin chân thành cảm ơn quý khách.";
 const r=reviewStyledRewrite(raw,k,now);
 assert.equal(r.draft,raw);assert.equal(r.approved_source,k.answer);
 assert.deepEqual(r.style_review,editGroqReply({...r,provider_response_verified:true,cached:false}));
 assert.equal(r.style_review.edited,"Anh/chị cần đối chiếu điều kiện hiện hành. Em cảm ơn anh/chị.");
 assert.equal(r.style_review.send,false);assert.equal(r.style_review.additionalModelCalls,0);
 assert.equal(r.semantic_verified,false);assert.equal(r.review_required,true);assert.equal(r.sent,false);
});
test("server editor preserves fallback and rejects stale or private source",()=>{
 const r=reviewStyledRewrite("Cam kết miễn phí",k,now);assert.equal(r.quality,"approved_source_fallback");assert.equal(r.style_review.edited,k.answer);
 assert.equal(reviewStyledRewrite("Quý khách cần đọc nguồn.",{...k,visibility:"private"},now),null);
 assert.equal(reviewStyledRewrite("Quý khách cần đọc nguồn.",k,Date.parse("2027-01-02")),null);
});

test("real-device samples: home loan and QR courtesy edits preserve conditions",()=>{
 const house="TPBank hỗ trợ vay mua nhà và xây sửa nhà. Việc cấp tín dụng phụ thuộc vào điều kiện sản phẩm, hồ sơ và quy định hiện hành.";
 const qr="QR Vạn năng TPBank là một giải pháp cho phép bạn nhận thanh toán từ nhiều nền tảng và hỗ trợ thanh toán đa quốc gia chỉ bằng một mã QR. Bạn cần kiểm tra điều kiện và phạm vi sử dụng theo chính sách hiện hành.";
 const a=editGroqReply(draftResult(house)),b=editGroqReply(draftResult(qr));
 assert.equal(a.edited,"Dạ, TPBank có hỗ trợ anh/chị vay mua nhà và xây sửa nhà. Việc cấp tín dụng phụ thuộc vào điều kiện sản phẩm, hồ sơ và quy định hiện hành.");
 assert.equal(b.edited,"QR Vạn năng TPBank giúp anh/chị nhận thanh toán từ nhiều nền tảng và hỗ trợ thanh toán đa quốc gia chỉ bằng một mã QR. Anh/chị cần kiểm tra điều kiện và phạm vi sử dụng theo chính sách hiện hành.");
 assert.equal(a.changes,1);assert.equal(b.changes,2);assert.equal(b.send,false);assert.equal(a.original,house);assert.equal(b.original,qr);
 assert.equal(editGroqReply(draftResult(house,"approved_source_fallback")).edited,house);
 assert.equal(editGroqReply(draftResult("Nội dung về Bạn cần tra cứu trong tài liệu.")).changes,0);
 assert.equal(editGroqReply(draftResult("Bạn cần kiểm tra điều kiện. Không áp dụng khi chưa đủ hồ sơ.")).edited,"Anh/chị cần kiểm tra điều kiện. Không áp dụng khi chưa đủ hồ sơ.");
});
