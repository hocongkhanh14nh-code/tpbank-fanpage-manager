// Pure Owner revocation policy; server authorization and row locks remain in index.ts.
export function approvalRevokeGuard(item,jobs,externalChecked){
 if(item?.status!=="approved"||item.published_at||!Number.isFinite(Date.parse(item.approved_at))||typeof item.body!=="string"||!item.body.trim())return "LOCKED";
 if(externalChecked!==true)return "METRICOOL_CHECK_REQUIRED";
 if(!Array.isArray(jobs)||jobs.some(j=>j.state!=="cancelled"))return "ACTIVE_JOB";
 return "";
}
const norm=s=>typeof s==="string"?s.normalize("NFC").replace(/\s+/g," ").trim():"";
const epoch=s=>{if(typeof s==="number"||typeof s==="string"&&/^\d+$/.test(s))return Number(s)*1000;return Date.parse(s);};
export function remoteMatch(item,row,jobs,edge){
 if(!row||typeof row.id!=="string"||!row.id)return "unknown";
 if(jobs.some(j=>j.remote_id&&j.remote_id===row.id))return "match";
 if(norm(row.message)&&norm(row.message)===norm(item.body))return "match";
 const at=epoch(row.scheduled_publish_time??row.created_time),target=epoch(item.scheduled_at);
 if(!Number.isFinite(at))return "unknown";
 if(Number.isFinite(target)&&Math.abs(at-target)<=60000)return norm(row.message)?"match":"unknown";
 // A missing caption in the published interval cannot establish absence.
 if(!norm(row.message)&&edge==="published_posts")return "unknown";
 return "clear";
}
