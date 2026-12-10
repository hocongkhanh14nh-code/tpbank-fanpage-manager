// Skill Sửa AI V1.0 — conservative Vietnamese post-editor for Owner Preview.
// No network, storage, inference, or semantic-equivalence claim. Only fixed courtesy edits.
const rules=Object.freeze([
 ["TPBank hỗ trợ vay mua nhà và xây sửa nhà.","Dạ, TPBank có hỗ trợ anh/chị vay mua nhà và xây sửa nhà."],
 ["TPBank có hỗ trợ vay mua nhà và xây sửa nhà.","Dạ, TPBank có hỗ trợ anh/chị vay mua nhà và xây sửa nhà."],
 ["TPBank có sản phẩm vay mua ô tô.","Dạ, TPBank có sản phẩm vay mua ô tô dành cho anh/chị."],
 ["Bạn cần ","Anh/chị cần "],
 ["Bạn có thể ","Anh/chị có thể "],
 ["Bạn vui lòng ","Anh/chị vui lòng "],
 ["QR Vạn năng TPBank là một giải pháp cho phép bạn nhận thanh toán ","QR Vạn năng TPBank giúp anh/chị nhận thanh toán "],
 ["Em xin cung cấp thông tin để anh/chị tham khảo.","Em gửi anh/chị thông tin tham khảo nhé."],
 ["Kính gửi Quý khách hàng,","Chào anh/chị,"],
 ["Kính gửi Quý khách,","Chào anh/chị,"],
 ["Kính thưa quý khách,","Chào anh/chị,"],
 ["Xin chào quý khách hàng.","Chào anh/chị."],
 ["Xin chào quý khách.","Chào anh/chị."],
 ["Rất hân hạnh được hỗ trợ quý khách.","Em sẵn sàng hỗ trợ anh/chị."],
 ["Quý khách hàng có thể ","Anh/chị có thể "],
 ["Quý khách có thể ","Anh/chị có thể "],
 ["Quý khách hàng cần ","Anh/chị cần "],
 ["Quý khách cần ","Anh/chị cần "],
 ["Quý khách vui lòng ","Anh/chị vui lòng "],
 ["Quý khách hàng vui lòng ","Anh/chị vui lòng "],
 ["Chúng tôi xin lưu ý rằng ","Anh/chị lưu ý rằng "],
 ["Quý khách cần lưu ý rằng ","Anh/chị lưu ý rằng "],
 ["Xin chân thành cảm ơn quý khách.","Em cảm ơn anh/chị."]
]);
const protectedText=x=>typeof x!=="string"||!x.trim()||x.length>1500||/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(x);
export function editGroqReply(r){
 if(!r||r.sent!==false||r.review_required!==true||r.semantic_verified!==false||r.provider_response_verified!==true||r.cached!==false||protectedText(r.draft)||protectedText(r.approved_source)||!["flexible_unverified_semantics","ai_exact_source","approved_source_fallback"].includes(r.quality))return null;
 const raw=r.draft,source=r.approved_source;
 const base={original:raw,approvedSource:source,skill:"Sửa AI V1.0",additionalModelCalls:0,semanticVerified:false,reviewRequired:true,send:false};
 // Never rewrite an approved-source fallback or an exact-source candidate.
 if(r.quality!=="flexible_unverified_semantics")return {...base,edited:raw,changes:0,status:"source_preserved"};
 // Only sentence-boundary replacements. No free-form generation, no deletion of business claims.
 let changes=0;
 let value=raw;
 for(const [from,to] of rules){
  const escaped=from.replace(/[.*+?^$(){}|[\]\\]/g,"\\$&");
  // Avoid partial courtesy matches inside quotes or clauses. Boundaries are deliberately narrow.
  const pattern=new RegExp("(^|[.!?] +|\\n+)"+escaped,"gu");
  value=value.replace(pattern,(all,lead,offset,whole)=>{
   // Complete sentence rules must end before whitespace or EOF.
   const next=whole[offset+all.length];
   if(/[.!?]$/.test(from)&&next!==undefined&&!/\s/.test(next))return all;
   changes++;return lead+to;
  });
 }
 if(protectedText(value))return {...base,edited:raw,changes:0,status:"editor_fallback"};
 return {...base,edited:value,changes,status:changes?"edited_for_review":"unchanged_for_review"};
}
