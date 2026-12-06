// V5.1 isolated preview. A human attestation is not a Meta verdict or AI verification.
export const QA_FIELDS=[
 ["Q01","Đúng brief, fanpage, mục tiêu, định dạng và loại nội dung"],
 ["Q02","Nguồn TPBank chính thức, hiệu lực và phạm vi công bố"],
 ["Q03","Nghiên cứu xu hướng, dữ liệu/bài tham khảo"],
 ["Q04","Đã tra cứu chính sách Meta hiện hành trước sáng tạo"],
 ["Q05","Từng tuyên bố, điều kiện, lãi suất, ưu đãi có căn cứ"],
 ["Q06","Hook, lợi ích, CTA, hashtag đúng ngữ cảnh, không spam"],
 ["Q07","Icon và bố cục caption phù hợp, không gây hiểu nhầm"],
 ["Q08","Logo, slogan, chính tả, thiết kế và hiển thị mobile"],
 ["Q09","Ảnh/video, chữ trên ảnh, quyền sử dụng, dữ liệu cá nhân"],
 ["Q10","CTA, liên hệ, QR, URL, trang đích được xác thực"],
 ["Q11","Nội dung trả lời tự động liên quan, nếu có"],
 ["Q12","Kiểm tra lại chính sách trước bàn giao/phê duyệt"]
];
const allowed=new Set(["PASS","WARNING","FAIL","NA"]);
function note(v,max){if(typeof v!=="string"||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))throw Error("INVALID");return v.trim();}
function url(v,kind){
 const s=note(v,500);let u;try{u=new URL(s);}catch{throw Error("INVALID");}
 const h=u.hostname.toLowerCase();
 const ok=kind==="bank"?(h==="tpb.vn"||h.endsWith(".tpb.vn")):(h==="transparency.meta.com"||h==="www.facebook.com"||h==="business.facebook.com"||h==="business-auth.facebook.com"||h==="about.fb.com"||h==="about.meta.com");
 if(!ok||u.protocol!=="https:"||u.username||u.password||u.search||u.hash||u.pathname==="/")throw Error("INVALID");
 return u.href;
}
export function canonicalQa(input,item){
 if(!input||input.confirm_reviewed!==true||!["organic","paid"].includes(input.mode)||!Array.isArray(input.checks)||input.checks.length!==12)throw Error("INVALID");
 const sources=input.sources;
 if(!sources||typeof sources!=="object")throw Error("INVALID");
 const bank=url(sources.bank,"bank"),community=url(sources.community,"meta"),distribution=url(sources.distribution,"meta"),ads=input.mode==="paid"?url(sources.ads,"meta"):"";
 if(community===distribution||(ads&&(ads===community||ads===distribution)))throw Error("INVALID");
 const map=new Map(),media=(Array.isArray(item.media_assets)?item.media_assets:[]).length>0;
 for(const c of input.checks){if(!c||!QA_FIELDS.some(x=>x[0]===c.id)||map.has(c.id)||!allowed.has(c.status))throw Error("INVALID");
  const naAllowed=c.id==="Q03"||c.id==="Q11"||(!media&&["Q08","Q09"].includes(c.id));
  if(c.status==="NA"&&!naAllowed)throw Error("INVALID");
  map.set(c.id,{id:c.id,status:c.status,evidence:note(c.evidence,350)});
 }
 const checks=QA_FIELDS.map(([id])=>map.get(id));
 if(checks.some(x=>!x))throw Error("INVALID");
 const overall=checks.some(x=>x.status==="FAIL")?"FAIL":checks.some(x=>x.status==="WARNING")?"WARNING":"PASS";
 return {skill_version:"1.3",method:"human_attested",mode:input.mode,sources:{bank,community,distribution,ads},checks,overall};
}
export function contentKey(item){
 const assets=Array.isArray(item.media_assets)?item.media_assets.map(a=>[a.type,a.bucket,a.path,a.sha256]):[];
 return JSON.stringify([item.title,item.body,item.source_notes??"",Array.isArray(item.tags)?item.tags:[],item.content_type??"post",item.platform??"facebook",item.scheduled_at?new Date(item.scheduled_at).toISOString():null,assets]);
}
export async function contentHash(item){const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(contentKey(item)));return Array.from(new Uint8Array(d),b=>b.toString(16).padStart(2,"0")).join("");}
export function vnToday(){const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;}
export async function gateReady(item,day=vnToday()){
 const q=item?.metadata?.preview_qa;
 if(!q||q.skill_version!=="1.3"||q.method!=="human_attested"||q.overall!=="PASS"||q.day!==day||typeof q.content_hash!=="string")return false;
 try{const checked=canonicalQa({...q,confirm_reviewed:true},item);return checked.overall==="PASS"&&q.content_hash===await contentHash(item);}catch{return false;}
}
