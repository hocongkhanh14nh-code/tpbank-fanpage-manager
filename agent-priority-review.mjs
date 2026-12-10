// Preview review-only policy. No network, credentials, customer data, dispatch or persistence.
const exact=(x,k)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const count=(x,max=1e9)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const day=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
export function reviewAnalytics(s,now=Date.now()){
 if(!Number.isFinite(now)||!exact(s,["source","from","to","observedAt","followers","posts","timingFrom","timingTo","timing"])||s.source!=="metricool_owner_import"||![s.from,s.to,s.timingFrom,s.timingTo].every(day)||s.from>s.to||s.timingFrom>s.timingTo||Date.parse(s.to)-Date.parse(s.from)>90*86400000||Date.parse(s.timingTo)-Date.parse(s.timingFrom)>6*86400000||typeof s.observedAt!=="string"||!Number.isFinite(Date.parse(s.observedAt))||Date.parse(s.observedAt)>now||Date.parse(s.observedAt)<Date.parse(s.to)||!count(s.followers)||!Array.isArray(s.posts)||s.posts.length>1000||!Array.isArray(s.timing)||s.timing.length>168)return null;
 if(s.posts.some(p=>!exact(p,["day","reach","interactions"])||!day(p.day)||p.day<s.from||p.day>s.to||!count(p.reach)||!count(p.interactions)))return null;
 if(s.timing.some(t=>!exact(t,["day","hour","score"])||!count(t.day,7)||t.day<1||!count(t.hour,23)||!count(t.score))||new Set(s.timing.map(t=>t.day+":"+t.hour)).size!==s.timing.length)return null;
 const reach=s.posts.reduce((a,p)=>a+p.reach,0),interactions=s.posts.reduce((a,p)=>a+p.interactions,0),slots=[];
 const fresh=now-Date.parse(s.observedAt)<=7*86400000&&now<=Date.parse(s.timingTo)+86400000;
 for(const t of [...s.timing].filter(t=>t.score>0).sort((a,b)=>b.score-a.score||a.day-b.day||a.hour-b.hour)){if(!slots.some(x=>x.day===t.day))slots.push({...t});if(slots.length===4)break;}
 return {scope:"private_import_unverified",from:s.from,to:s.to,followers:s.followers,posts:s.posts.length,reach,interactions,topShare:interactions?Math.max(...s.posts.map(p=>p.interactions))/interactions:null,smallSample:s.posts.length<20,slots:fresh&&slots.length===4?slots:[],timingStatus:fresh&&slots.length===4?"experiment_only":"stale_or_insufficient",schedule:false,release:false};
}
export function reviewLegacy(e){
 if(!exact(e,["identityVerified","snapshotCurrent","remoteState"])||e.identityVerified!==true||e.snapshotCurrent!==true||!["published","scheduled","absent","unknown"].includes(e.remoteState))return {status:"HOLD",reason:"unverified",mutate:false,retry:false};
 return {status:"REVIEW",reason:e.remoteState,mutate:false,retry:false};
}
export function reviewHandoff(e){
 const flags=["consent","consentCurrent","contextVerified","humanTakeover","duplicate","rboEligible","slaConfigured"];
 const hold=reason=>({status:"HOLD",reason,assign:false,send:false});
 if(!exact(e,["mode","channel","intent",...flags])||e.mode!=="synthetic"||flags.some(k=>typeof e[k]!=="boolean"))return hold("invalid_scope");
 if(e.intent==="decline")return hold("stop_sales");
 if(e.intent!=="consultation"||e.channel!=="messenger"||!e.contextVerified||e.humanTakeover||e.duplicate)return hold("manual_review");
 if(!e.consent||!e.consentCurrent||!e.rboEligible||!e.slaConfigured)return hold("missing_evidence");
 return {status:"REVIEW",reason:"handoff_candidate",assign:false,send:false};
}
export function fivePriorities(report){
 const s=report?.snapshot;
 if(report?.scope!=="owner_preview_read_only"||report.releaseAllowed!==false||report.liveActivationAllowed!==false||report.liveWrites!==0||report.providerInferenceCalls!==0||!s||!["legacy_remote_scheduled","active_metricool_handoffs","overdue_queued","stuck_jobs","uncertain_jobs","duplicate_open_groups","reserved_vnd","unsettled_reservations","eligible_providers"].every(k=>count(s[k]))||typeof s.worker_recent!=="boolean"||typeof s.publishing_enabled!=="boolean"||typeof s.full_ai_enabled!=="boolean")return null;
 const legacy=s.legacy_remote_scheduled+s.active_metricool_handoffs;
 const e=report.legacyEvidence;
 const futureVerified=legacy>0&&!s.active_metricool_handoffs&&exact(e,["total","verified_future","overdue"])&&[e.total,e.verified_future,e.overdue].every(v=>count(v))&&e.total===s.legacy_remote_scheduled&&e.verified_future===e.total&&e.overdue===0;
 const fault=!s.worker_recent||!s.publishing_enabled||s.overdue_queued||s.stuck_jobs||s.uncertain_jobs||s.duplicate_open_groups;
 return [{id:"P1",state:!fault&&(!legacy||futureVerified)?"REVIEW":"HOLD",reason:futureVerified&&!fault?"Scheduler nội bộ: theo dõi giao nhận; lịch từ xa cũ chỉ đối soát, không tạo lịch mới":legacy?"Đối soát lịch từ xa còn tồn; không chuyển lịch hoặc đăng lại":"Kiểm tra hàng đợi nội bộ và kết quả đăng Facebook"},{id:"P2",state:"REVIEW",reason:"Phân tích số liệu tổng hợp; giờ đăng chỉ thử nghiệm"},{id:"P3",state:"HOLD",reason:"Cần QA độc lập và kiểm chứng Marketing"},{id:"P4",state:"HOLD",reason:"Cần bằng chứng đồng ý, RBO và SLA"},{id:"P5",state:fault||s.reserved_vnd||s.unsettled_reservations||!s.eligible_providers||s.full_ai_enabled?"HOLD":"REVIEW",reason:"Kiểm tra worker và ngân sách; không tự sửa hoặc phát hành"}];
}
