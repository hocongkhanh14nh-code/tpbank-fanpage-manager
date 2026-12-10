// Closed synthetic roster proposal. No real staff, customer identifiers, writes or dispatch.
const products=['qr','pos','softpos','business_account','payroll','auto_loan','financial_education'];
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const count=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
export function proposeHandoff(e,roster,sla,now){
 const hold=reason=>({status:'HOLD',reason,assign:false,send:false});
 if(!exact(e,['mode','channel','intent','product','consent','consentCurrent','contextVerified','humanTakeover','duplicate'])||e.mode!=='synthetic'||!products.includes(e.product)||!['consent','consentCurrent','contextVerified','humanTakeover','duplicate'].every(k=>typeof e[k]==='boolean'))return hold('invalid_scope');
 if(e.intent==='decline')return hold('stop_sales');
 if(e.channel!=='messenger'||!['consultation','application'].includes(e.intent)||!e.consent||!e.consentCurrent||!e.contextVerified||e.humanTakeover||e.duplicate)return hold('manual_review');
 if(!exact(sla,['approvedForSimulation','minutes'])||sla.approvedForSimulation!==true||!count(sla.minutes,1440)||sla.minutes<1||!Number.isFinite(now)||!Number.isFinite(new Date(now+sla.minutes*60000).getTime()))return hold('missing_sla');
 if(!Array.isArray(roster)||roster.length>100)return hold('invalid_roster');
 const seen=new Set();
 for(const r of roster){if(!exact(r,['id','active','approvedForSimulation','available','specialties','capacity','open','relationship'])||typeof r.id!=='string'||!/^sim-rbo-[a-z0-9-]{1,24}$/.test(r.id)||seen.has(r.id)||!['active','approvedForSimulation','available','relationship'].every(k=>typeof r[k]==='boolean')||!Array.isArray(r.specialties)||r.specialties.length>products.length||r.specialties.some(x=>!products.includes(x))||new Set(r.specialties).size!==r.specialties.length||!count(r.capacity,1000)||!count(r.open,1000))return hold('invalid_roster');seen.add(r.id);}
 const candidates=roster.filter(r=>r.active&&r.approvedForSimulation&&r.available&&r.capacity>r.open&&r.specialties.includes(e.product)).sort((a,b)=>Number(b.relationship)-Number(a.relationship)||a.open/a.capacity-b.open/b.capacity||a.id.localeCompare(b.id));
 if(!candidates.length)return hold('no_eligible_rbo');
 return {status:'REVIEW',candidate:candidates[0].id,eligible:candidates.length,deadline:new Date(now+sla.minutes*60000).toISOString(),assign:false,send:false,scope:'synthetic_only'};
}
