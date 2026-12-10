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
// An explicit product in the question takes precedence over post context.
const productHints={
 "account-product":/\btai khoan thanh toan\b/,
 "account-shopname":/\bshopname\b/,
 "auto-product":/\b(?:o to|oto|xe hoi|xe con|vay xe|tai tro xe)\b/,
 "business-product":/\b(?:kinh doanh|sxkd|vay kd|von kd)\b/,
 "card-product":/\bthe tin dung\b/,
 "deposit-product":/\btiet kiem\b/,
 "home-product":/\b(?:vay (?:mua|xay|sua|xay sua) nha|vay nha)\b/,
 "qr-product":/\b(?:qr|ma van nang)\b/,
 "softpos-product":/\bsoftpos\b/
};
const extraPublicTopics=new Set(["account-product","account-shopname","card-product","home-product","softpos-product"]);
const publicInfo=/\b(?:tim hieu|thong tin|gioi thieu|la gi|dung de lam gi|co (?:tai khoan|the tin dung|san pham|softpos|vay))\b/;
const individualized=/\b(?:tu van|dang ky|giup toi|ho tro|gap nhan vien|lien he|inbox|chuyen doi|so sanh|hop voi|mua duoc|nen|loi|khong duoc|khong can|dung nhan|dung tu van)\b/;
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
 const named=Object.keys(productHints).filter(id=>productHints[id].test(q));
 if(named.length>1)return hold("mixed_public_topics");
 let matched=sources.filter(s=>clean(s.question)===q||(aliases[s.id]||[]).includes(q));
 if(!matched.length){
  const intent=classifyV2(query,channel==="comment"?verifiedPostText:"");
  if(named.length===1&&extraPublicTopics.has(named[0])&&publicInfo.test(q)&&!individualized.test(q)&&!["complaint","decline","consultation","praise"].includes(intent.intent)){
   matched=sources.filter(s=>s.id===named[0]);
  }else if(intent.intent==="product_information"){
   const fallback=topicByIntent[intent.product];
   if((named.length===0||named[0]===fallback)&&!individualized.test(q))matched=sources.filter(s=>s.id===fallback);
  }
 }
 if(matched.length!==1)return hold("uncertain");
 const s=matched[0],items=rows.filter(r=>r.topic===s.id&&r.source_url===s.url&&referenceStatus(r,now)==="source_verified_reference");
 if(items.length!==1)return hold(items.length?"conflicting_sources":"source_unavailable");
 const r=items[0];
 // Source link only. Historical announcements are never treated as current eligibility or offer.
 const answer="Dạ, anh/chị có thể tham khảo thông tin TPBank về "+titles[s.id]+" tại "+r.final_url+". Điều kiện áp dụng hiện hành cần được đối chiếu thêm.";
 return {state:"ai_support",route:"official_reference",reason:"verified_public_topic_link",answer,reference:{id:r.id,version:r.version,url:r.final_url,content_hash:r.content_hash},assign:false,rboId:null,send:false,customerDispatchAuthorized:false};
}


// Owner-only synthetic route: exact source lines gate fixed paraphrases. No live dispatch change.
const verifiedDescriptions=Object.freeze({"qr-product":{"evidence":"QR Vạn năng - Trải nghiệm thanh toán đa nền tảng, đa quốc gia Siêu NHANH và chuyển tiền SIÊU TIỆN chỉ với 01 mã QR duy nhất.","answer":"Dạ, QR Vạn năng TPBank hỗ trợ thanh toán từ nhiều nền tảng và nhiều quốc gia qua một mã QR. Anh/chị đang tìm giải pháp nhận thanh toán cho cửa hàng phải không ạ?"},"softpos-product":{"evidence":"TPBank SoftPOS - Giải pháp biến Smartphone thành máy quẹt thẻ di động, chẳng cần tới máy POS. Tiện lợi và tiết kiệm chi phí cho chủ shop. Thanh toán dễ dàng với mọi loại thẻ contactless, chỉ cần chạm thẻ lên mặt lưng điện thoại đã cài đặt ứng dụng TPBank SoftPOS thực hiện thanh toán. Khám phá ngay!","answer":"Dạ, TPBank SoftPOS giúp sử dụng điện thoại thông minh phù hợp để nhận thanh toán thẻ không tiếp xúc mà không cần máy POS riêng. Anh/chị muốn tìm hiểu cách đăng ký cho cửa hàng ạ?"},"auto-product":{"evidence":"Vay mua ô tô tại ngân hàng nào hiệu quả và uy tín có phải là niềm trăn trở hiện tại của bạn? TPBank sẽ đồng hành với bạn để ước muốn sở hữu chiếc xe thành hiện thực ngay hôm nay với gói vay mua ô tô nhiều ưu đãi, thủ tục nhanh gọn.","answer":"Dạ, TPBank có giới thiệu sản phẩm vay mua ô tô. Anh/chị đang tìm hiểu vay mua xe mới hay xe đã qua sử dụng ạ? Điều kiện cấp tín dụng cần đối chiếu theo từng trường hợp."},"home-product":{"evidence":"Đồng hành cùng TPBank trên con đường xây dựng một tổ ấm tuyệt vời, là nơi giúp bạn biến giấc mơ thành sự thật thật với gói sản phẩm vay mua nhà trả góp cùng nhiều ưu đãi và có hình thức vay mua nhà trả góp linh hoạt.","answer":"Dạ, TPBank có giới thiệu giải pháp vay mua nhà trả góp. Anh/chị đang tìm hiểu vay mua nhà hay xây sửa nhà ạ? Điều kiện cấp tín dụng cần kiểm tra theo từng trường hợp."},"business-product":{"evidence":"Vay vốn kinh doanh luôn là nhu cầu thiết yếu của cá nhân kinh doanh, hộ kinh doanh và doanh nghiệp khi cần mở rộng cơ sở kinh doanh, khởi nghiệp. Hiểu được điều đó, TPBank mang đến giải pháp vay thế chấp với thủ tục đơn giản, thời gian xử lý nhanh cùng nhiều ưu đãi linh hoạt, giúp Bạn dễ dàng tiếp cận nguồn vốn và đạt được mục tiêu kinh doanh.","answer":"Dạ, TPBank có giới thiệu giải pháp vay thế chấp phục vụ nhu cầu vốn kinh doanh. Anh/chị cần vốn bổ sung hoạt động kinh doanh hay đang dự định mở rộng cửa hàng ạ? Điều kiện vay cần được đối chiếu."},"account-product":{"evidence":"Hướng dẫn mở và sử dụng tài khoản thanh toán tại TPBank","answer":"Dạ, TPBank có hướng dẫn mở và sử dụng tài khoản thanh toán. Anh/chị muốn tìm hiểu mở tài khoản hay cách sử dụng tài khoản ạ?"},"account-shopname":{"evidence":"Chọn TÀI KHOẢN SHOPNAME, trọn TRIỆU ĐƠN!","answer":"Dạ, TPBank từng giới thiệu tài khoản Shopname dành cho chủ cửa hàng. Đây là thông tin giới thiệu trước đây; khả năng đăng ký và ưu đãi hiện hành cần được kiểm tra thêm. Anh/chị đang kinh doanh cửa hàng phải không ạ?"},"card-product":{"evidence":"Thẻ tín dụng quốc tế TPBank World Mastercard","answer":"Dạ, TPBank có giới thiệu các sản phẩm thẻ tín dụng quốc tế, trong đó có World Mastercard. Anh/chị đang tìm hiểu mở thẻ hay cách sử dụng thẻ ạ? Quyền lợi và điều kiện cần đối chiếu theo từng loại thẻ."},"deposit-product":{"evidence":"Tiết kiệm thường lĩnh lãi định kỳ","answer":"Dạ, TPBank có giới thiệu sản phẩm tiết kiệm, trong đó có hình thức lĩnh lãi định kỳ. Anh/chị muốn tìm hiểu các hình thức gửi tiết kiệm ạ? Lãi suất và điều kiện cần kiểm tra theo thời điểm."}});

const sourceLine=s=>s.normalize("NFC").replace(/\s+/g," ").trim().toLowerCase();
export function routeBranchExplanation(query,channel,rows,now=Date.now(),verifiedPostText=""){
 const result=routeBranchQuery(query,channel,rows,now,verifiedPostText);
 if(result.route!=="official_reference")return result;
 const r=rows.find(x=>x.id===result.reference.id&&x.version===result.reference.version&&x.content_hash===result.reference.content_hash);
 const fact=r&&verifiedDescriptions[r.topic];
 if(!fact||typeof r.content!=="string"||r.content.length>200000||!r.content.split(/\r?\n/).some(l=>sourceLine(l)===sourceLine(fact.evidence)))return result;
 return {...result,reason:"verified_public_description",answer:fact.answer+" Nguồn tham khảo: "+r.final_url,reference:{...result.reference,descriptionEvidence:true}};
}
