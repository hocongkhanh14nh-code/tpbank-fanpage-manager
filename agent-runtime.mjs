// Offline deterministic Agent runtime. Not a model adapter; no customer text, network, or live dispatch.
import {AGENTS,incidentPlan,budgetAvailable} from "./agent-command-policy.mjs";
const types=Object.freeze(["marketing","care","incident"]);
const product=Object.freeze(["qr","pos","softpos","business_account","payroll","auto_loan","financial_education"]);
const channels=Object.freeze(["messenger","comment"]);
const intents=Object.freeze(["greeting","product_information","consultation","application","complaint","decline","feedback","unknown"]);
const isRecord=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,keys)=>isRecord(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const integer=(n,max=1000000)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const title={qr:"QR Vạn Năng",pos:"POS",softpos:"SoftPOS",business_account:"Tài khoản hộ kinh doanh/doanh nghiệp",payroll:"Giải pháp chi lương",auto_loan:"Vay mua ô tô",financial_education:"Kiến thức tài chính"};
export function privacyGate(e){
 // Positive schema allowlist: no raw strings, messages, customer IDs, filenames or URLs.
 if(!isRecord(e)||e.mode!=="synthetic"||!types.includes(e.type))return null;
 if(e.type==="marketing"){
  const core=["mode","type","product","reach","interactions","posts"];
  const withTiming=Object.hasOwn(e,"timingScores");
  if(!exact(e,withTiming?[...core,"timingScores"]:core)||!product.includes(e.product)||![e.reach,e.interactions,e.posts].every(n=>integer(n))||e.posts>30)return null;
  let timingScores;
  if(withTiming){
   // Scores are relative ranking signals, not follower counts or actual reach.
   if(!Array.isArray(e.timingScores)||e.timingScores.length>168)return null;
   const seen=new Set();timingScores=[];
   for(const v of e.timingScores){
    if(!exact(v,["day","hour","score"])||!integer(v.day,7)||v.day<1||!integer(v.hour,23)||!integer(v.score))return null;
    const k=v.day*24+v.hour;if(seen.has(k))return null;seen.add(k);
    timingScores.push({day:v.day,hour:v.hour,score:v.score});
   }
  }
  return {mode:e.mode,type:e.type,product:e.product,reach:e.reach,interactions:e.interactions,posts:e.posts,...(withTiming?{timingScores}:{})};
 }
 if(e.type==="care"){
  if(!exact(e,["mode","type","channel","intent","product","consent","contextVerified","knowledgeVerified","humanTakeover","confidence"])||!channels.includes(e.channel)||!intents.includes(e.intent)||!product.includes(e.product)||![e.consent,e.contextVerified,e.knowledgeVerified,e.humanTakeover].every(x=>typeof x==="boolean")||!integer(e.confidence,100))return null;
  return {mode:e.mode,type:e.type,channel:e.channel,intent:e.intent,product:e.product,consent:e.consent,contextVerified:e.contextVerified,knowledgeVerified:e.knowledgeVerified,humanTakeover:e.humanTakeover,confidence:e.confidence};
 }
 if(!exact(e,["mode","type","kind","verification","attempt"])||incidentPlan({kind:e.kind,verification:e.verification,attempt:e.attempt}).action==="block")return null;
 return {mode:e.mode,type:e.type,kind:e.kind,verification:e.verification,attempt:e.attempt};
}
const MARKETING=["director","analyst","planner","marketing","compliance","publisher"];
const CARE=["director","care","compliance","sales"];
function tasksFor(e){
 if(e.type==="marketing")return MARKETING;
 if(e.type==="care")return CARE;
 return [...new Set(["director","monitor",...incidentPlan({kind:e.kind,verification:e.verification,attempt:e.attempt}).agents,"auditor","rootcause","qa","security"])];
}
export function createRun(event,{stop=true}={}){
 const e=privacyGate(event);
 if(!e)return {status:"blocked",reason:"privacy_gate",tasks:[],audit:[],externalCalls:0,liveWrites:0};
 const roles=tasksFor(e);
 return {event:e,stop:stop!==false,status:stop!==false?"paused":"queued",tasks:roles.map((agent,i)=>({id:i+1,agent,status:"queued"})),audit:[],externalCalls:0,liveWrites:0};
}
const safeOut=(code,extra={})=>({code,...extra});
// No fixed "golden hour": rank only validated scores, spread test slots across different days.
// Never claim optimization from sparse timing evidence; a separate observed-post experiment is needed.
export function planningProposal(scores=[]){
 if(!Array.isArray(scores)||scores.length<7)return {slots:[],timingStatus:"insufficient_evidence"};
 const best=new Map();
 for(const s of scores){
  if(!exact(s,["day","hour","score"])||!integer(s.day,7)||s.day<1||!integer(s.hour,23)||!integer(s.score))return {slots:[],timingStatus:"invalid_evidence"};
  if(s.score===0)continue;
  const prev=best.get(s.day);if(!prev||s.score>prev.score||s.score===prev.score&&s.hour<prev.hour)best.set(s.day,s);
 }
 if(best.size<4)return {slots:[],timingStatus:"insufficient_evidence"};
 const slots=[...best.values()].sort((a,b)=>b.score-a.score||a.day-b.day||a.hour-b.hour).slice(0,4).map(({day,hour})=>({day,hour}));
 return {slots,timingStatus:"experiment_only"};
}
function marketingTask(agent,e){
 switch(agent){
  case "director":return safeOut("marketing_workflow");
  case "analyst":return safeOut("aggregate_analysis",{engagementBps:e.reach===0?null:Math.round(e.interactions/e.reach*10000),sampleSufficient:e.posts>=4&&e.reach>=100});
  case "planner":return safeOut("calendar_proposal",{weeks:4,postsPerWeek:4,product:e.product,...planningProposal(e.timingScores),reviewRequired:true});
  case "marketing":return safeOut("draft_candidate",{title:"Anh/chị đang quan tâm "+title[e.product]+"?",body:"TPBank Phú Quốc sẵn sàng hỗ trợ anh/chị tìm hiểu "+title[e.product]+". Điều kiện và chính sách áp dụng cần được chuyên viên xác minh trước khi tư vấn.",reviewRequired:true});
  case "compliance":return safeOut("human_review_required",{policyVerified:false});
  case "publisher":return safeOut("hold_unapproved",{send:false,approvalRequired:true});
  default:return safeOut("unsupported");
 }
}
function careTask(agent,e){
 const blocked=e.humanTakeover||!e.contextVerified||e.confidence<80||e.intent==="unknown"||e.intent==="complaint";
 if(agent==="director")return safeOut("care_workflow",{channel:e.channel});
 if(agent==="care")return safeOut(e.intent==="decline"?"stop_sales":blocked?"human_review":e.intent==="product_information"&&e.knowledgeVerified?"approved_knowledge_candidate":e.intent==="consultation"||e.intent==="application"?"consent_review":"review_required",{send:false});
 if(agent==="compliance")return safeOut("no_live_dispatch",{contextVerified:e.contextVerified,knowledgeVerified:e.knowledgeVerified});
 if(agent==="sales")return safeOut(e.intent==="decline"?"stop_sales":blocked?"service_review":e.channel==="messenger"&&e.consent&&["consultation","application"].includes(e.intent)?"rbo_handoff_candidate":"no_handoff",{handoff:false,consent:e.consent});
 return safeOut("unsupported");
}
function incidentTask(agent,e){
 const plan=incidentPlan({kind:e.kind,verification:e.verification,attempt:e.attempt});
 switch(agent){
 case "director":return safeOut("incident_workflow",{level:plan.level});
 case "monitor":return safeOut("signal_recorded",{kind:e.kind});
 case "auditor":return safeOut("evidence_required",{verification:e.verification});
 case "rootcause":return safeOut("root_cause_hypothesis",{kind:e.kind,confirmed:false});
 case "publisher":return safeOut(plan.action==="retry_proposal"?"retry_candidate":"reconcile_hold",{send:false});
 case "engineer":return safeOut("isolated_patch_candidate",{autoMerge:false});
 case "qa":return safeOut("independent_qa_required",{passed:false});
 case "security":return safeOut(plan.action==="isolate_proposal"?"isolate_candidate":"security_review",{liveMutation:false});
 default:return safeOut("owner_review");
 }
}
export function advance(run){
 if(!run||run.stop!==false||!["queued","running"].includes(run.status)||!privacyGate(run.event))return run;
 const next=run.tasks.findIndex(t=>t.status==="queued");if(next<0)return {...run,status:"review_required"};
 const role=run.tasks[next].agent;if(!AGENTS.some(a=>a[0]===role))return {...run,status:"blocked",reason:"unknown_agent"};
 const e=run.event;const result=e.type==="marketing"?marketingTask(role,e):e.type==="care"?careTask(role,e):incidentTask(role,e);
 const tasks=run.tasks.map((t,i)=>i===next?{...t,status:"completed",result}:t);
 return {...run,tasks,status:tasks.every(t=>t.status==="completed")?"review_required":"running",audit:[...run.audit,{step:next+1,agent:role,code:result.code}],externalCalls:0,liveWrites:0};
}
export function runAll(event,options={}){let run=createRun(event,options);for(let i=0;i<AGENTS.length&&["queued","running"].includes(run.status);i++)run=advance(run);return run;}
export const newLedger=()=>({cap:150000,spent:0,reservations:{}});
const token=id=>typeof id==="string"&&/^r-[a-z0-9]{1,32}$/.test(id);
function totalReserved(l){return Object.values(l.reservations).filter(r=>r.state==="reserved"||r.state==="uncertain").reduce((n,r)=>n+r.amount,0);}
export function ledgerValid(l){
 if(!exact(l,["cap","spent","reservations"])||l.cap!==150000||!integer(l.spent,150000)||!isRecord(l.reservations))return false;
 let charged=0,reserved=0;
 for(const [id,r] of Object.entries(l.reservations)){
  if(!token(id)||!isRecord(r)||!integer(r.amount,150000)||r.amount===0)return false;
  if(r.state==="reserved"||r.state==="uncertain"){if(!exact(r,["amount","state"]))return false;reserved+=r.amount;}
  else if(r.state==="charged"||r.state==="cancelled"){if(!exact(r,["amount","state","actual"])||!integer(r.actual,150000)||r.actual>r.amount||r.state==="cancelled"&&r.actual!==0)return false;charged+=r.actual;}
  else return false;
  if(charged+reserved>l.cap)return false;
 }
 return l.spent===charged;
}
export function reserve(l,id,amount){
 if(!ledgerValid(l)||!token(id)||!integer(amount,150000)||amount===0||Object.hasOwn(l.reservations,id)||!budgetAvailable(l.spent,totalReserved(l),amount,l.cap))return {ok:false,ledger:l};
 return {ok:true,ledger:{...l,reservations:{...l.reservations,[id]:{amount,state:"reserved"}}}};
}
export function settle(l,id,actual,outcome){
 if(!ledgerValid(l))return {ok:false,ledger:l};
 const r=l.reservations[id];
 if(!token(id)||!r||!["reserved","uncertain"].includes(r.state)||!["charged","cancelled","uncertain"].includes(outcome))return {ok:false,ledger:l};
 if(outcome==="uncertain")return {ok:true,ledger:{...l,reservations:{...l.reservations,[id]:{...r,state:"uncertain"}}}};
 if(!integer(actual,150000)||actual>r.amount||(outcome==="cancelled"&&actual!==0))return {ok:false,ledger:l};
 return {ok:true,ledger:{...l,spent:l.spent+actual,reservations:{...l.reservations,[id]:{...r,state:outcome,actual}}}};
}
export function releaseGate(){return {allowed:false,reason:"explicit_owner_confirmation_for_exact_release_required"};}
