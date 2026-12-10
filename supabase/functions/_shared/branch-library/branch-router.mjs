// Shared candidate router. Only low-risk public product queries can return a fresh source link.
import {normalize,classify} from "./policy-core.mjs";
import {referenceStatus,supportDecision} from "./policy.mjs";
import {sources} from "./source-catalog.mjs";
import {classifyV2} from "../../fanpage-webhook-v38/intent-v2.mjs";
const clean=v=>normalize(v).replace(/[?!.,:;]+/g," ").replace(/\s+/g," ").trim();
const aliases={
 "account-product":["tai khoan thanh toan la gi","tpbank co tai khoan thanh toan khong","tim hieu tai khoan thanh toan tpbank"],
 "account-shopname":["shopname la gi","shopname tpbank","tim hieu shopname"],
 "auto-product":["tpbank co vay mua o to khong","tpbank co cho vay mua o to khong","tim hieu vay mua o to","vay mua o to"],
 "business-product":["tpbank co vay kinh doanh khong","tpbank co cho vay kd ko","tim hieu vay kinh doanh"],
 "card-product":["tpbank co the tin dung khong","the tin dung tpbank","tim hieu the tin dung tpbank"],
 "deposit-product":["tpbank co tiet kiem khong","tiet kiem tpbank","tim hieu tiet kiem dien tu"],
 "home-product":["tpbank co vay mua nha khong","tim hieu vay mua nha","vay mua nha"],
 "qr-product":["qr van nang la gi","qr van nang tpbank","tim hieu qr van nang"],
 "softpos-product":["softpos la gi","softpos tpbank la gi","tim hieu softpos"]
};
const titles={"account-product":"tài khoản thanh toán","account-shopname":"Shopname","auto-product":"vay mua ô tô","business-product":"vay kinh doanh","card-product":"thẻ tín dụng","deposit-product":"tiết kiệm","home-product":"vay mua nhà","qr-product":"QR Vạn năng","softpos-product":"SoftPOS"};
const topicByIntent={auto:"auto-product",business:"business-product",qr:"qr-product",deposit:"deposit-product"};
export function branchInputAllowed(query,channel){
 return ["messenger","comment"].includes(channel)&&typeof query==="string"&&!!query.trim()&&query.length<=200&&
  classify(query)==="general"&&!/[\d@<>\r\n]|https?:|www\./i.test(query)&&
  !/\b(?:phi|lai|mien phi|mien giam|han muc|bao nhieu|dieu kien|ky han|thu tuc|uu dai|khuyen mai|ho so)\b/i.test(clean(query))&&
  !["complaint","decline"].includes(classifyV2(query).intent);
}
export function routeBranchQuery(query,channel,rows,now=Date.now(),verifiedPostText=""){
 const hold=reason=>({...supportDecision(reason),answer:null,reference:null,customerDispatchAuthorized:false});
 if(!branchInputAllowed(query,channel))return hold("policy_or_uncertain");
 const q=clean(query);
 if(!Array.isArray(rows)||rows.length>9)return hold("invalid_reference_index");
 let matched=sources.filter(s=>clean(s.question)===q||(aliases[s.id]||[]).includes(q));
 if(!matched.length){
  const intent=classifyV2(query,channel==="comment"?verifiedPostText:"");
  if(intent.intent==="product_information")matched=sources.filter(s=>s.id===topicByIntent[intent.product]);
 }
 if(matched.length!==1)return hold("uncertain");
 const s=matched[0],items=rows.filter(r=>r.topic===s.id&&r.source_url===s.url&&referenceStatus(r,now)==="source_verified_reference");
 if(items.length!==1)return hold(items.length?"conflicting_sources":"source_unavailable");
 const r=items[0];
 // Source link only. Historical announcements are never treated as current eligibility or offer.
 const answer="Dạ, anh/chị có thể tham khảo thông tin TPBank về "+titles[s.id]+" tại "+r.final_url+". Điều kiện áp dụng hiện hành cần được đối chiếu thêm.";
 return {state:"ai_support",route:"official_reference",reason:"verified_public_topic_link",answer,reference:{id:r.id,version:r.version,url:r.final_url,content_hash:r.content_hash},assign:false,rboId:null,send:false,customerDispatchAuthorized:false};
}
