// Shared lifecycle policy. Provider operations and durable persistence are separate.
export const STATES=["draft","sending","scheduled","uncertain","published","canceling","cancelled","blocked"];
export function next(state,event,remote=null){
 if(event==="approve"&&state==="draft")return "sending";
 if(event==="accepted"&&["sending","uncertain"].includes(state)&&remote==="scheduled")return "scheduled";
 if(event==="ambiguous"&&["sending","canceling"].includes(state))return "uncertain";
 if(event==="rejected"&&state==="sending")return "blocked";
 if(event==="reconcile"&&["scheduled","sending","uncertain","canceling"].includes(state)){
  if(remote==="published")return "published";
  if(remote==="scheduled")return "scheduled";
  if(remote==="cancelled")return "cancelled";
  return "uncertain";
 }
 if(event==="cancel"&&state==="scheduled")return "canceling";
 if(event==="cancelled"&&state==="canceling"&&remote==="cancelled")return "cancelled";
 throw Error("INVALID_TRANSITION");
}
export function canReserve(job,revision,now){
 return job?.state==="draft"&&job.attempts===0&&job.revision===revision&&Number.isFinite(Date.parse(job.scheduled_at))&&Date.parse(job.scheduled_at)>now;
}
export function verifiedRemote(job,remote){
 if(!remote||remote.job_id!==job.id||typeof remote.remote_id!=="string"||!remote.remote_id.startsWith("QA-")||Date.parse(remote.scheduled_at)!==Date.parse(job.scheduled_at)||!["scheduled","published","cancelled"].includes(remote.status))return null;
 return remote.status;
}
export function isTerminal(state){return ["published","cancelled","blocked"].includes(state)}
