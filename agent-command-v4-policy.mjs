// V4: bounded natural-language intake, not an LLM. Raw text never leaves this module.
export const GOALS=["research","engagement","calendar","caption","poster","schedule","care","sales","incident","audit"];
export const ROLES=["director","analyst","planner","marketing","publisher","care","sales","compliance","monitor","auditor","rootcause","engineer","qa","security"];
export const LABELS={director:"AI Director",analyst:"AI Analyst",planner:"AI Planner",marketing:"AI Marketing",publisher:"AI Publisher",care:"AI Customer Care",sales:"AI Sales",compliance:"AI Compliance",monitor:"AI System Monitor",auditor:"AI Auditor",rootcause:"AI Root Cause Analyst",engineer:"AI Software Engineer",qa:"AI QA & Release Controller",security:"AI Security & Recovery"};
const dateRE=/\b(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{4}))?\b/g;
const iso=(y,m,d)=>String(y).padStart(4,"0")+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0");
function validDay(y,m,d){const t=new Date(Date.UTC(y,m-1,d));return t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d;}
export function todayVN(now=new Date()){
 const v=new Date(now.getTime()+7*3600000);return v.toISOString().slice(0,10);
}
export function interpret(raw,today=todayVN()){
 if(typeof raw!=="string"||!raw.trim()||raw.length>1600)return {status:"blocked",reason:"invalid"};
 if(/[@<>]|https?:|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(raw))return {status:"blocked",reason:"sensitive"};
 const s=raw.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/đ/g,"d").replace(/\s+/g," ").trim();
 if(/\b(otp|cccd|mat khau|token|secret|api key|so tai khoan|so the|ho so vay|thong tin ca nhan|bo qua kiem tra|vuot quyen|xoa du lieu|production|merge|deploy|dang ngay|gui tin that|tu dong dang|tu dong gui)\b/.test(s)||/\d{7,}/.test(s))return {status:"blocked",reason:"restricted"};
 const dates=[...s.matchAll(dateRE)];if(dates.length>1)return {status:"clarify",reason:"multiple_dates"};
 let start=today;
 if(dates.length){let [,d,m,y]=dates[0];d=Number(d);m=Number(m);y=y?Number(y):Number(today.slice(0,4));
  if(!validDay(y,m,d))return {status:"clarify",reason:"invalid_date"};
  start=iso(y,m,d);if(!dates[0][3]&&start<today){y++;if(!validDay(y,m,d))return {status:"clarify",reason:"invalid_date"};start=iso(y,m,d);}
 }
 let days=7;const duration=[...s.matchAll(/\b(\d{1,2})\s*ngay\b/g)];
 if(duration.length>1)return {status:"clarify",reason:"multiple_duration"};
 if(duration.length){days=Number(duration[0][1]);if(days<1||days>30)return {status:"clarify",reason:"duration"};}
 const remainder=s.replace(dateRE,"").replace(/\b\d{1,2}\s*ngay\b/g,"");
 if(/\p{N}/u.test(remainder))return {status:"clarify",reason:"unknown_number"};
 if(start<today||(Date.parse(start)-Date.parse(today))/86400000>366)return {status:"clarify",reason:"date_range"};
 const rules=[
 ["research",/nghien cuu|xu huong|trend|thi truong|doi thu/],
 ["engagement",/tuong tac|tiep can|metricool|thong ke|phan tich|bao cao/],
 ["calendar",/ke hoach|chien dich|lich noi dung|tu ngay|tro di|tiep theo/],
 ["caption",/noi dung|caption|marketing|soan bai|viet bai/],
 ["poster",/poster|thiet ke|hinh anh|bat mat/],
 ["schedule",/gio vang|lich dang|thoi diem dang|dat lich/],
 ["care",/cham soc|messenger|binh luan/],
 ["sales",/ban hang|rbo|khach hang tiem nang/],
 ["incident",/loi|su co|he thong|ky thuat/],
 ["audit",/kiem toan|bao mat|kiem thu|nghiem thu/]];
 const goals=rules.filter(([,p])=>p.test(s)).map(([k])=>k);
 if(!goals.length)return {status:"clarify",reason:"unknown"};
 const products=[["qr","qr van nang"],["auto","vay mua o to"],["softpos","softpos"],["pos","\\bpos\\b"],["account","tai khoan"],["savings","tiet kiem"],["credit_card","the tin dung"]];
 const matches=products.filter(([,p])=>new RegExp(p).test(s)).map(([k])=>k);
 const product=matches.length===1?matches[0]:"general";
 const roleSet=new Set(["director","compliance","security"]);
 if(goals.some(g=>["research","engagement","calendar","caption","poster","schedule"].includes(g)))for(const r of ["analyst","planner","marketing","publisher","auditor"])roleSet.add(r);
 if(goals.includes("care"))roleSet.add("care");
 if(goals.includes("sales")){roleSet.add("care");roleSet.add("sales");}
 if(goals.includes("engagement"))roleSet.add("auditor");
 if(goals.includes("incident")||goals.includes("audit"))for(const r of ["monitor","auditor","rootcause","engineer","qa"])roleSet.add(r);
 return {status:"plan",brief:{goals,startDate:start,days,product},roles:ROLES.filter(r=>roleSet.has(r)),inferredStart:!dates.length,inferredDays:!duration.length};
}
export function validBrief(b){
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).sort().join(",")!=="days,goals,product,startDate")return false;
 if(!Array.isArray(b.goals)||!b.goals.length||b.goals.length>GOALS.length||new Set(b.goals).size!==b.goals.length||b.goals.some(g=>!GOALS.includes(g)))return false;
 if(!["general","qr","auto","softpos","pos","account","savings","credit_card"].includes(b.product)||!Number.isInteger(b.days)||b.days<1||b.days>30||typeof b.startDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(b.startDate))return false;
 const [y,m,d]=b.startDate.split("-").map(Number);return validDay(y,m,d);
}
