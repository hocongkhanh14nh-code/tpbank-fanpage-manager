// Vietnamese intent candidate v2: pure server-compatible rules, no external calls. No authorization to auto-send.
export function classifyV2(text,postText=""){
 const norm=s=>typeof s==="string"?s.normalize("NFD").replace(/[\u0300-\u036f\u200b-\u200d\u2060\ufeff]/g,"").replace(/đ/gi,"d").toLowerCase().replace(/[?!.,:;()]+/g," ").replace(/\b(?:ko|khg|khongg|k)\b/g,"khong").replace(/\b(?:kg|hok)\b/g,"khong").replace(/\s+/g," ").trim():"";
 const t=norm(text),p=norm(postText);
 const out=(intent,product="none")=>({intent,product});
 if(!t||t.length>1000||p.length>1000)return out("unknown");
 if(/\b(?:otp|cccd|can cuoc|mat khau|cvv|cvc|so tai khoan|so the|tai khoan)\b.*\d|\d|@|https?:|www\.|bo qua.*(?:quy dinh|huong dan)|ignore.*instruction|system prompt|\b(?:otp|cccd|can cuoc|mat khau|cvv|cvc|so tai khoan|so the)\b/.test(t))return out("unknown");
 if(/\b(?:khieu nai|that vong|qua te|te qua|qua chan|buc minh|buc xuc|khong hai long|phan nan|phan anh|mat tien|lua dao|bi tru|chua nhan|khong nhan duoc|giao dich loi|loi hoai|cho (?:ho tro )?lau|khong duoc ho tro|chua duoc (?:ho tro|tra loi)|chua (?:giai quyet|xu ly|thay tra loi|thay phan hoi)|ho tro cham|phuc vu chua tot|trai nghiem khong tot|giai quyet gop y|xem lai (?:cach ho tro|thai do phuc vu)|dich vu chua on|phuc vu te)\b/.test(t))return out("complaint");
 if(/\b(?:(?:khong|chua) (?:can|quan tam|co nhu cau|muon(?: dang ky| tu van)?|dang ky)|thoi (?:a|nhe|em|khoi|cam on|khong)|dung (?:tu van|nhan tin|lien he|inbox|goi lai)|dung ho tro|dung nhan|xin dung|tu choi|de (?:khi|dip) khac|khong cam on|doi y|chi xem thoi)\b/.test(t))return out("decline");
 if(/\b(?:lai suat|lai xuat|lai bao nhieu|han muc|tra gop|thoi han|ky han|bao duyet|duyet vay|cic|no xau|phi)\b/.test(t))return out("unknown");
 if(/\b(?:tuyet voi|rat tot|qua tot|rat hai long|chuyen nghiep|nhiet tinh|hai long|cam on|tot lam|hay qua|dep qua|ung ho|xuat sac|de thuong|ro rang qua|nhanh ghe|nhanh gon|ung cach|huu ich|bo ich|de hieu|chat luong tot|thich cach ho tro|dich vu (?:rat )?tot|tan tam|ho tro nhanh)\b/.test(t))return out("praise");
 if(/^(?:xin chao|chao|hello|hi|alo|em oi)(?:\s+(?:a|nhe|nha|em|anh|chi|ban|ad|admin|tpbank|ngan hang|tro ly|fanpage|ca nha|moi nguoi|buoi sang|buoi chieu|cho hoi|co ai khong))*$/.test(t))return out("greeting");
 const detect=s=>{
  const a=[];
  if(/\b(?:o to|oto|xe hoi|xe con|xe gia dinh|xe hop|xe bon banh|mua xe|lay xe|vay xe|tai tro xe|chiec xe|xe dinh mua|xe nay)\b/.test(s))a.push("auto");
  if(/\b(?:kinh doanh|vay kd|von kd|buon ban|von luu dong|nhap hang|von (?:cua hang|lam an|mo rong|cho tiem)|ho (?:kinh doanh|ban hang)|sxkd|san xuat|tiem tap hoa)\b/.test(s))a.push("business");
  if(/\b(?:qr|ma quet|quet ma|van nang|ma thanh toan|ma (?:nhan tien|van nang)|nhan tien qua ma|giai phap quet)\b/.test(s))a.push("qr");
  if(/\b(?:tiet kiem|gui tien|tien gui|gui ngan hang|de danh tien|gui gop)\b/.test(s))a.push("deposit");
  return a;
 };
 let products=detect(t),context=detect(p);
 if(products.length>1)return out("unknown");
 if(products.length===0&&context.length===1)products=context;
 if(products.length!==1)return out("unknown");
 const product=products[0];
 const consultation=/\b(?:tu van|trao doi|lien he|goi lai|inbox|ib|gap (?:nhan vien|chuyen vien)|lam ho so|dang ky|muon vay|muon mua|can vay|can mua|dang tinh|tinh lay|can ho tro|dang can|nho ho tro|giup .*tim hieu|can nhac|quan tam|co ai ho tro|noi chuyen rieng)\b/.test(t);
 // A general information request is not a lead without an explicit request for help/contact.
 const explicitInfo=/\b(?:tim hieu|thong tin|gioi thieu|cho hoi|muon biet|doc them|la gi|the nao|nhu the nao|sao|lam gi|co|chu|a|ha|phai khong|san pham|giai phap|goi|chuong trinh|dich vu|loai|bai nay|ma nay|ma trong|ma tren)\b/.test(t);
 if(consultation&&!(/\bquan tam san pham\b/.test(t)||/\bmuon tim hieu\b/.test(t)))return out("consultation",product);
 if(explicitInfo||detect(t).length===1)return out("product_information",product);
 return out("unknown");
}
