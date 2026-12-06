// Local rule-based triage. No customer identifiers or external AI calls.
export const normalize=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase().replace(/\s+/g," ").trim();
export function scanPost(text){
 const t=normalize(text),rules=[
 ["HIGH","Cam kết cấp tín dụng/duyệt vay tuyệt đối",/bao (duyet|dau)|duyet 100%|cam ket (duyet|giai ngan)|chac chan (duyet|giai ngan)|khong can tham dinh/],
 ["HIGH","Yêu cầu công khai thông tin nhạy cảm",/(gui|comment|binh luan|de lai|cung cap).{0,45}(otp|mat khau|cccd|so tai khoan|so the)/],
 ["REVIEW","Lãi suất, phí hoặc ưu đãi cần nguồn còn hiệu lực",/lai suat|mien phi|phi dich vu|0%|uu dai|hoan tien/],
 ["REVIEW","Dấu hiệu câu kéo tương tác",/(like|share|chia se|tag|binh luan|comment).{0,35}(ngay|de nhan|nhan qua|bat buoc)|tag.{0,20}(ban be|3 nguoi)/],
 ["REVIEW","Ngôn từ giật gân/cam kết khó kiểm chứng",/100%|duy nhat|tot nhat|so 1|khong rui ro|khong dieu kien/]];
 return rules.filter(([, ,re])=>re.test(t)).map(([level,label])=>({level,label}));
}
export function classify(text, channel, entries=[]){
 const t=normalize(text);
 if(!t||t.length>500)return {category:"unknown",outcome:"handoff",answer:"Chuyển nhân viên phụ trách."};
 if(/otp|mat khau|cccd|can cuoc|so tai khoan|so the|\d{8,}|[\w.+-]+@[\w.-]+\.[a-z]{2,}/.test(t))return {category:"sensitive",outcome:"handoff",answer:"Không cung cấp thông tin cá nhân tại đây. Chuyển nhân viên xử lý qua kênh an toàn."};
 if(/khieu nai|lua dao|mat tien|bi tru|to cao|buc xuc|gian lan/.test(t))return {category:"complaint",outcome:"handoff",answer:"Chuyển quản lý xử lý."};
 if(/lai suat|bieu phi|phi dich vu|muc phi|ho so vay|han muc|vay von|vay mua|vay tien|giai ngan/.test(t))return {category:"loan_or_rate",outcome:"handoff",answer:"Chuyển nhân viên xác minh thông tin và tư vấn theo điều kiện thực tế."};
 if(/mo tai khoan|dang ky pos|softpos|lap pos/.test(t))return {category:"lead",outcome:"handoff",answer:"Ghi nhận nhu cầu; chuyển nhân viên tư vấn. Không yêu cầu dữ liệu nhạy cảm qua bình luận."};
 const match=entries.find(k=>normalize(k.question)===t&&k.active!==false);
 if(match)return {category:"faq",outcome:"template_draft",answer:match.answer,source_url:match.source_url,knowledge_id:match.id};
 if(channel==="comment"&&/quan tam|tu van|cho hoi|inbox/.test(t))return {category:"interest",outcome:"handoff",answer:"Cảm ơn anh/chị đã quan tâm. Vui lòng nhắn tin cho Fanpage để nhân viên tư vấn."};
 return {category:"unknown",outcome:"handoff",answer:"Chưa có thông tin đã xác minh. Chuyển nhân viên phụ trách."};
}
export function validSource(value){
 try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&(u.hostname==="tpb.vn"||u.hostname.endsWith(".tpb.vn"));}catch{return false}
}
export function transition(status,action){
 if(action==="restore_post"&&status==="archived")return {status:"draft",clearApproval:true,clearSchedule:true};
 if(status!=="approved")return null;
 if(action==="cancel_approval")return {status:"draft",clearApproval:true,clearSchedule:true};
 if(action==="cancel_schedule")return {status:"approved",clearApproval:false,clearSchedule:true};
 if(action==="archive_post")return {status:"archived",clearApproval:true,clearSchedule:true};
 return null;
}