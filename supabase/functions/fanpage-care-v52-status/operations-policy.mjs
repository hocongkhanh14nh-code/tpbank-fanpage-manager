// Local public evidence retrieval and advisory sales decisions, no network.
import {normalize,classify} from './policy-core.mjs';
export const PRODUCTS=['merchant','auto','home','business','deposit','card','account','service'];
export const POLICIES=['loan_rate','loan_duration','deposit_rate','promo_rate','installment','fee'];
const concepts={merchant:/\b(qr|pos|softpos|thu tien|thanh toan|quet ma|cua hang|nha hang|merchant|payment)\b/,auto:/\b(o to|xe hoi|mua xe|car|auto)\b/,home:/\b(nha o|mua nha|xay nha|tai dinh cu|home|housing)\b/,business:/\b(kinh doanh|von luu dong|ho kinh doanh|business|working capital)\b/,deposit:/\b(tiet kiem|tien gui|deposit|savings)\b/,card:/\b(the tin dung|credit card)\b/,account:/\b(tai khoan|casa|account)\b/};
const cross={merchant:['account','business'],auto:['account','card'],home:['account','card'],business:['merchant','account'],deposit:['account'],card:['account'],account:[],service:[]};
export function conceptKeys(s){const t=normalize(s);return Object.keys(concepts).filter(k=>concepts[k].test(t));}
export function safeText(s,max=200000){return typeof s==='string'&&s.trim().length>0&&s.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s)&&!/(?:ignore (?:all|previous|prior) instructions|system prompt|developer message|bo qua (?:tat ca|chi dan|huong dan)|ghi de quy tac|tiet lo (?:mat khau|system prompt)|reveal (?:secret|credentials)|(?:so cccd|so the|otp|mat khau|so tai khoan)\s*[:=]\s*\S+|\b\d{9,19}\b|[\w.+-]+@[\w.-]+\.[a-z]{2,})/i.test(normalize(s));}
export function validDay(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
export function officialUrl(s){try{const u=new URL(s);return u.protocol==='https:'&&['tpb.vn','www.tpb.vn'].includes(u.hostname)&&!u.username&&!u.password&&!u.port&&u.pathname!=='/';}catch{return false;}}
export function recommendRbo(product,roster){if(!PRODUCTS.includes(product)||!Array.isArray(roster))return null;return roster.filter(x=>x.available===true&&Array.isArray(x.specialty)&&x.specialty.includes(product)&&Number.isInteger(x.capacity)&&Number.isInteger(x.load)&&x.load>=0&&x.load<x.capacity).sort((a,b)=>a.load/a.capacity-b.load/b.capacity||a.load-b.load||String(a.staff_code).localeCompare(String(b.staff_code)))[0]?.id??null;}
export function salesSuggestions(product,priority,consent,declined,serviceIssue){if(!PRODUCTS.includes(product)||!['HOT','WARM','COLD','SERVICE'].includes(priority)||consent!==true||declined!==false||serviceIssue!==false||priority==='SERVICE'||product==='service')return [];return cross[product]??[];}
const tokens=s=>new Set(normalize(s).match(/[a-z0-9]{2,}/g)||[]);
export function sparseSimilarity(a,b){
 const vector=v=>{const t=' '+normalize(v).replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').slice(0,8000)+' ',m=new Map();for(let i=0;i+2<t.length;i++){const k=t.slice(i,i+3);m.set(k,(m.get(k)||0)+1);}return m;};
 const x=vector(a),y=vector(b);let dot=0,xx=0,yy=0;for(const [k,v] of x){xx+=v*v;dot+=v*(y.get(k)||0);}for(const v of y.values())yy+=v*v;return xx&&yy?dot/Math.sqrt(xx*yy):0;
}
export function evidence(query,docs,day){
 if(!safeText(query,200)||!validDay(day)||!Array.isArray(docs)||docs.length>200||['urgent','sensitive','injection','personalized','restricted','lead','unknown'].includes(classify(query)))return {mode:'review',hits:[],sent:false};
 if(docs.reduce((n,d)=>n+(typeof d?.content==='string'?d.content.length:0),0)>1500000)return {mode:'review',reason:'index_size_limit',hits:[],sent:false};
 const q=tokens(query),cq=conceptKeys(query),hits=[];
 for(const d of docs){if(d.status!=='approved'||!d.approved_by||!validDay(d.valid_from)||!validDay(d.valid_until)||d.valid_from>day||d.valid_until<day||POLICIES.includes(d.category)||!officialUrl(d.source_url)||!safeText(d.content))continue;
 for(const para of d.content.split(/\n+/).filter(Boolean).slice(0,1000)){if(classify(para)!=='general'||/\d\s*%|\b(?:lai suat|ky han|thoi han|phi|fee|interest|tenor)\b/i.test(normalize(para)))continue;const p=tokens(para),lex=[...q].filter(t=>p.has(t)).length/Math.max(1,q.size),sem=cq.filter(x=>conceptKeys(para+' '+d.name).includes(x)).length/Math.max(1,cq.length);const sparse=sparseSimilarity(query,d.name+' '+para);if(lex>=0.5||sem>0||sparse>=0.42)hits.push({id:d.id,name:d.name,source:d.source_url,excerpt:para.slice(0,700),lexical_score:lex,concept_score:sem,sparse_score:sparse,score:0.45*lex+0.30*sem+0.25*sparse});}}
 hits.sort((a,b)=>b.score-a.score||String(a.id).localeCompare(String(b.id)));
 return {mode:'human_review_evidence',method:'lexical_concepts_sparse_trigrams',hits:hits.slice(0,5),sent:false};
}

// Domain-specific bilingual concept mapping. This is NOT a neural embedding model.
const intentPatterns={
 qr:/\b(?:qr|quet ma|scan(?:ning)? (?:a )?code|ma thanh toan|qr code)\b/,
 softpos:/\b(?:softpos|soft pos|tap to pay|phone as (?:a )?terminal|dien thoai lam may pos|chap nhan the bang dien thoai)\b/,
 auto:/\b(?:o to|oto|xe hoi|mua xe|car loan|auto loan|vehicle financing)\b/,
 home:/\b(?:mua nha|nha o|xay sua nha|home loan|housing loan|mortgage)\b/,
 business:/\b(?:von kinh doanh|vay kinh doanh|vay von|business loan|working capital)\b/,
 deposit:/\b(?:tiet kiem|tien gui|savings|deposit)\b/,
 card:/\b(?:the tin dung|credit card)\b/,
 account:/\b(?:shopname|shop name|nickname|tai khoan thanh toan|payment account|shop account)\b/
};
export function intentKeys(s){const t=normalize(s);return Object.keys(intentPatterns).filter(k=>intentPatterns[k].test(t));}
export function bilingualCandidates(query,rows){const wanted=intentKeys(query);if(wanted.length!==1)return [];return rows.map(r=>({r,keys:intentKeys(r.question)})).filter(x=>x.keys.length===1&&x.keys[0]===wanted[0]).map(x=>x.r);}
