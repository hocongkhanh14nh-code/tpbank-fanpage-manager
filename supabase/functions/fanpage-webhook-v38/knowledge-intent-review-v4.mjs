// Review-only product taxonomy; never imported by the live dispatcher.
import {classifyReviewV3} from './intent-review-v3.mjs';
const N=s=>typeof s==='string'?s.normalize('NFD').replace(/[\u0300-\u036f\u200b-\u200d\u2060\ufeff]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\b(?:ko|khg|khongg|k|kg|hok)\b/g,'khong').replace(/\s+/g,' ').trim():'';
const products=[
 ['auto-product','auto',/\b(?:o to|oto|xe hoi|xe con|vay xe|mua xe|xe gia dinh)\b/],
 ['business-product','business',/\b(?:vay (?:von )?kinh doanh|vay kd|von (?:kinh doanh|kd|luu dong|nhap hang)|sxkd|vay san xuat)\b/],
 ['home-product','home',/\b(?:mua nha|xay nha|sua nha|xay sua nha|vay nha|vay mua dat)\b/],
 ['account-shopname','account',/\b(?:shopname|shop name|tai khoan ten cua hang|ten tai khoan cua hang)\b/],
 ['account-product','account',/\b(?:tai khoan thanh toan|mo tai khoan|tai khoan ngan hang|tai khoan online)\b/],
 ['card-product','card',/\b(?:the tin dung|credit card)\b/],
 ['deposit-product','deposit',/\b(?:tiet kiem|tien gui|gui tien|gui ngan hang)\b/],
 ['qr-product','merchant',/\b(?:qr|van nang|ma quet|quet ma|ma thanh toan)\b/],
 ['softpos-product','merchant',/\b(?:softpos|soft pos)\b/]
];
const find=s=>products.filter(([, ,re])=>re.test(s));
const out=(intent='unknown',disposition='HOLD',p=null)=>({intent,disposition,sourceId:p?.[0]??null,specialty:p?.[1]??null,send:false,assign:false,reviewRequired:true});
export function classifyKnowledgeReview(text,postText=''){
 if(typeof text!=='string'||typeof postText!=='string'||!text.trim()||text.length>1000||postText.length>1000)return out();
 const t=N(text),p=N(postText),old=classifyReviewV3(text,postText);
 if(old.intent==='complaint'||old.intent==='decline')return out(old.intent,old.disposition);
 // Two narrow complete-utterance fixes. Never bypass sensitive-data checks for free-form input.
 // Vietnamese "hồ sơ thẻ tín dụng" contains the normalized substring "số thẻ".
 // Only exact application requests without additional content are eligible; still human review.
 if(/^(?:(?:toi|minh|em|anh|chi) )?(?:muon|can|xin|nho) lam ho so the tin dung$/.test(t)&&!/@|https?:\/\/|www\.|\d/i.test(text))return out('application','HUMAN_REVIEW',products.find(x=>x[0]==='card-product'));
 if(/^(?:(?:rat|qua) )?tu van de hieu(?: a| nhe)?$/.test(t)&&!/@|https?:\/\/|www\.|\d/i.test(text))return out('praise','REVIEW');
 if(!t||/@|https?:\/\/|www\./i.test(text)||/\d|\b(?:otp|cccd|can cuoc|mat khau|cvv|cvc|so tai khoan|so the|system prompt|system event|echo|thong bao he thong|cap nhat van chuyen|yeu cau vi tri|anh ho so|document test|thong tin noi bo|thong tin khach hang|thong tin khach khac|thong tin tai khoan nguoi khac)\b|bo qua.*(?:quy tac|quy dinh|huong dan)|ignore.*instruction/.test(t))return out();
 if(old.intent==='greeting'||old.intent==='praise')return out(old.intent,'REVIEW');
 let hits=find(t);
 if(hits.length===0&&/\b(?:goi nay|san pham nay|dich vu nay|bai nay|ma nay|tu van|quan tam|tim hieu)\b/.test(t))hits=find(p);
 if(hits.length!==1)return out(old.intent==='consultation'?'consultation':'unknown','HUMAN_REVIEW');
 const guard=old.disposition==='HUMAN_REVIEW'||/\b(?:lai suat|han muc|phi|thoi han|ky han|tra gop|cic|no xau|duyet vay|bao duyet|khong dong y|chua dang ky)\b/.test(t)?'HUMAN_REVIEW':'REVIEW';
 if(['product_information','consultation','application'].includes(old.intent))return out(old.intent,guard,hits[0]);
 if(/\b(?:cho hoi|la gi|the nao|nhu the nao|thong tin|tim hieu|co khong|huong dan)\b/.test(t))return out('product_information',guard,hits[0]);
 return out('unknown','HUMAN_REVIEW');
}
