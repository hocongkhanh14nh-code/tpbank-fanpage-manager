// Review-only classifier. No provider, send, assignment, or activation capability.
import {classifyV2} from './intent-v2.mjs';
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f\u200b-\u200d\u2060\ufeff]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\b(?:ko|khg|khongg|k|kg|hok)\b/g,'khong').replace(/\s+/g,' ').trim();
export function classifyReviewV3(text,postText=''){
 const result=(intent='unknown',product='none',disposition='HOLD')=>({intent,product,disposition,send:false,assign:false});
 if(typeof text!=='string'||typeof postText!=='string'||!text.trim()||text.length>1000||postText.length>1000)return result();
 if(/@|https?:\/\/|www\./i.test(text)||/\b(?:thong tin noi bo|thong tin khach hang|thong tin khach khac|thong tin tai khoan nguoi khac)\b/.test(normalize(text)))return result();
 const t=normalize(text),p=normalize(postText);
 if(!t||/\d|@|https?:|www\.|\b(?:otp|cccd|can cuoc|mat khau|cvv|cvc|so tai khoan|so the|system prompt|system event|echo|thong bao he thong|cap nhat van chuyen|yeu cau vi tri|anh ho so|document test)\b|bo qua.*(?:quy tac|quy dinh|huong dan)|ignore.*instruction|thong tin (?:khach|tai khoan nguoi khac)/i.test(t))return result();
 const complaint=/\b(?:khieu nai|phan nan|phan anh|khong hai long|that vong|buc minh|buc xuc|giao dich (?:gap )?loi|ung dung bao loi|chua (?:duoc (?:xu ly|ho tro|giai quyet|tra loi)|co giai dap|phan hoi)|thong tin (?:tu van )?khong nhat quan|(?:bai viet va )?tu van khong giong nhau|phuc vu cham|khong duoc giai dap|mat tien|lua dao|bi tru|khong nhan duoc)\b/.test(t);
 const old=classifyV2(text,postText);
 if(complaint||old.intent==='complaint')return result('complaint','none','SERVICE_REVIEW');
 // A direct withdrawal or privacy objection takes precedence over product interest.
 const hardStop=/\b(?:huy yeu cau|rut lai yeu cau|dung (?:chuyen|gui|ban|lien he|tu van|nhan tin|goi|ho tro)|xin dung|tu choi|khong dong y (?:chia se|chuyen|cung cap)|khong muon nhan|khong co nhu cau|khong can tu van|khong muon (?:tu van|dang ky nua)|chi xem thoi)\b/.test(t);
 const partial=/\b(?:chua (?:muon dang ky|dang ky|quyet dinh|dong y)|khong dong y)\b/.test(t);
 const consult=/\b(?:tu van|trao doi|noi chuyen|giai thich giup|huong dan lua chon|giup .*tim hieu|muon biet phuong an|tim hieu .*phu hop|lien he|goi lai|gap (?:nhan vien|chuyen vien))\b/.test(t);
 const application=/\b(?:muon|can|xin|cho(?: minh| em)?|nho) (?:bat dau (?:lam )?ho so|dang ky|lam ho so|nop ho so)\b/.test(t)&&!/\b(?:cach|thu tuc|huong dan|lam the nao)\b/.test(t)&&!/\b(?:khong|chua) (?:muon |can )?(?:dang ky|lam ho so|nop ho so)\b/.test(t);
 if(hardStop||((old.intent==='decline'||partial)&&!(consult&&partial)&&!application))return result('decline','none','STOP_SALES');
 const cleaned=t.replace(/^(?:ad|admin|shop) oi\s+/,'').replace(/^(?:minh|da|em|toi) (?=chao\b)/,'');
 if(old.intent==='greeting'||/^(?:(?:xin )?chao|hello|hi|alo|ad oi|admin (?:co )?online khong|co ai truc khong)(?:\s+(?:a|oi|nhe|nha|em|anh|chi|ban|ad|admin|shop|tpbank|ngan hang|ca nha|buoi sang|buoi chieu))*$/.test(cleaned))return result('greeting','none','REVIEW');
 const products=s=>{const a=[];if(/\b(?:o to|oto|xe hoi|xe con|mua xe|vay xe|xe gia dinh)\b/.test(s))a.push('auto');if(/\b(?:qr|van nang|ma quet|ma thanh toan|quet ma)\b/.test(s))a.push('qr');if(/\b(?:tiet kiem|tien gui|gui tien|gui ngan hang)\b/.test(s))a.push('deposit');if(/\b(?:vay (?:kinh doanh|kd)|von (?:kinh doanh|kd|luu dong)|sxkd|tai khoan (?:ho )?kinh doanh)\b/.test(s)||!a.length&&/\b(?:kinh doanh|ho kinh doanh|buon ban)\b/.test(s))a.push('business');return a;};
 let ps=products(t);if(!ps.length)ps=products(p);const product=ps.length===1?ps[0]:'none';
 const guard=partial||ps.length>1||/\b(?:lai suat|han muc|phi|thoi han|tra gop|cic|no xau|duyet vay)\b/.test(t)?'HUMAN_REVIEW':'REVIEW';
 if(application&&!/\b(?:khong|chua) (?:muon |can )?(?:dang ky|lam ho so|nop ho so)\b/.test(t))return result('application',product,guard);
 if(consult)return result('consultation',product,guard);
 if(old.intent==='praise'||/\b(?:chuc .*thanh cong|huong dan ro rang|trinh bay de hieu|bai viet huu ich|cam on|nhiet tinh|rat tot)\b/.test(t))return result('praise','none','REVIEW');
 if(old.intent==='product_information'||/\b(?:qr|pos|softpos|chi luong|tai khoan|the|tiet kiem|ung dung|vay|lai suat|han muc)\b/.test(t)&&/\b(?:cho hoi|thong tin|nguon|la gi|the nao|nhu the nao|loai nao|o dau|huong dan|co|can tim hieu)\b/.test(t))return result('product_information',product,guard);
 return result(old.intent==='consultation'?'consultation':'unknown',old.intent==='consultation'?old.product:'none',old.intent==='consultation'?guard:'HOLD');
}
