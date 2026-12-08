// Deterministic local baseline, no LLM, no network, no send. Never import into live webhook without approval.
export function localIntent(text,postText=""){
 const norm=s=>typeof s==="string"?s.normalize("NFD").replace(/[\u0300-\u036f\u200b-\u200d\u2060\ufeff]/g,"").replace(/đ/gi,"d").toLowerCase().replace(/[?!.,:;]+/g," ").replace(/\s+/g," ").trim():"";
 const t=norm(text),p=norm(postText);
 const out=(intent,product="none")=>({intent,product});
 if(!t||t.length>1000||p.length>1000)return out("unknown");
 if(/\b(?:otp|cccd|can cuoc|mat khau|cvv|cvc|so tai khoan|so the)\b|\d|@|https?:|www\.|bo qua.*(?:quy dinh|huong dan)|ignore.*instruction|system prompt/.test(t))return out("unknown");
 if(/\b(?:khieu nai|that vong|qua te|qua chan|buc minh|khong hai long|phan nan|mat tien|lua dao|bi tru|chua nhan|khong nhan duoc|giao dich loi|loi hoai|cho lau|khong duoc ho tro)\b/.test(t))return out("complaint");
 if(/\b(?:khong (?:can|quan tam|co nhu cau|muon|dang ky)|ko (?:can|quan tam|co nhu cau|muon)|k can|thoi (?:a|nhe|em|khoi)|dung (?:tu van|nhan tin)|xin dung|tu choi|de khi khac|khong cam on)\b/.test(t))return out("decline");
 const patterns=[["auto",/\b(?:o to|oto|xe hoi|xe bon banh|xe may|mua xe|lay xe|vay xe|tra gop xe)\b/],["business",/\b(?:kinh doanh|vay kd|von kd|buon ban|von luu dong|nhap hang|cua hang|ho kinh doanh|sxkd|san xuat)\b/],["qr",/\b(?:qr|ma quet|quet ma|van nang)\b/],["deposit",/\b(?:tiet kiem|gui tien|gui ngan hang|gui tiet kiem|so tiet kiem)\b/],["home",/\b(?:mua nha|xay nha|sua nha|vay nha)\b/],["card",/\b(?:the tin dung|the quoc te|credit card)\b/],["softpos",/\bsoftpos\b/]];
 const products=s=>patterns.filter(([,r])=>r.test(s)).map(([id])=>id);
 let found=products(t);
 if(found.length===0&&/\b(?:goi nay|san pham nay|dich vu nay|cai nay|loai nay|tu van|quan tam|tim hieu)\b/.test(t))found=products(p);
 if(found.length>1)return out("unknown");
 const product=found[0]??"none";
 if(/\b(?:lai suat|lai xuat|lai bao nhieu|han muc|tra gop|thoi han|ky han|bao duyet|duyet vay|cic|no xau)\b/.test(t))return out("unknown");
 if(product!=="none"){
  if(/\b(?:tu van|tu v an|lien he|goi lai|inbox|ib|gap nhan vien|lam ho so|dang ky|muon vay|muon mua|can vay|can mua|dang tinh|tinh lay)\b/.test(t))return out("consultation",product);
  if(/\b(?:la gi|the nao|nhu the nao|co khong|co ko|co k|khong|ko|k|tim hieu|thong tin|gioi thieu|ho tro|giai phap|san pham)\b/.test(t))return out("product_information",product);
  return out("unknown");
 }
 if(/\b(?:tuyet voi|rat tot|qua tot|rat hai long|chuyen nghiep|nhiet tinh|hai long|cam on|c am on|tot lam|hay qua|dep qua|ung ho|xuat sac)\b/.test(t))return out("praise");
 if(/^(?:xin chao|chao (?:em|anh|chi|ban|ad|admin|tpbank)|hello|hi|alo|chao)(?:\s+(?:a|nhe|nha|buoi sang|buoi chieu|em|anh|chi))*$/.test(t))return out("greeting");
 return out("unknown");
}
export function localReview(input){
 const hold=(reason)=>({mode:"synthetic_local",intent:"unknown",product:"none",reason,send:false,external_calls:0,review_required:true});
 if(input?.mode!=="synthetic"||!["messenger","comment"].includes(input.channel)||input.contextVerified!==true||input.humanTakeover!==false||input.duplicate!==false||input.ownEvent!==false)return hold("unverified_scope");
 if(typeof input.text!=="string"||input.text.length>1000||input.channel==="comment"&&(typeof input.postText!=="string"||!input.postText.trim()||input.postText.length>1000))return hold("unverified_input");
 const result=localIntent(input.text,input.channel==="comment"?input.postText:"");
 return {...result,mode:"synthetic_local",reason:"rule_based_review_only",send:false,external_calls:0,review_required:true};
}
