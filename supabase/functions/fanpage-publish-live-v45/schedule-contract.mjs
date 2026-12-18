// Candidate request construction only. No network, no credential, no live execution.
export const DESTINATION=Object.freeze({organizationId:"6b239ebb449a83f4e329d660",channelId:"6b239f43b77058c040f77d3b",pageId:"103251161490806",timezone:"Asia/Ho_Chi_Minh"});
const id=x=>typeof x==="string"&&/^[0-9a-f]{24}$/i.test(x);
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export function buildSchedule(job,ctx){
 if(ctx?.mode!=="mock")throw Error("LIVE_NOT_ENABLED");
 if(ctx.ownerApproved!==true||ctx.latestApprovalId!==job?.approvalId||job.status!=="approved"||!hash(job.snapshotHash)||ctx.currentSnapshotHash!==job.snapshotHash)throw Error("APPROVAL_INVALID");
 if(!Object.keys(DESTINATION).every(k=>ctx.destination?.[k]===DESTINATION[k]))throw Error("DESTINATION_INVALID");
 if(ctx.routeExclusive!==true||ctx.metaActive!==0||ctx.uncertainRemote!==false||ctx.calendarComplete!==true||ctx.externalMatches!==0)throw Error("ROUTE_CONFLICT");
 if(!["PASS","WARNING"].includes(job.compliance)||(job.compliance==="WARNING"&&ctx.warningAcknowledged!==true))throw Error("COMPLIANCE_INVALID");
 if(!Number.isInteger(ctx.queuedCount)||ctx.queuedCount<0||ctx.queuedCount>=10||ctx.queuePaused!==false||ctx.quotaVerified!==true)throw Error("QUEUE_UNAVAILABLE");
 if(!Number.isFinite(ctx.now)||!Number.isFinite(job.dueAt)||job.dueAt<ctx.now+900000||job.dueAt>ctx.now+75*86400000)throw Error("SCHEDULE_INVALID");
 if(typeof job.caption!=="string"||!job.caption.trim()||!Array.isArray(job.posterHashes)||job.posterHashes.length<1||job.posterHashes.length>4||!job.posterHashes.every(hash)||!Array.isArray(ctx.assets)||ctx.assets.length!==job.posterHashes.length||ctx.assets.some((a,i)=>!id(a.id)||a.organizationId!==DESTINATION.organizationId||a.status!=="ready"||a.type!=="image"||a.sha256!==job.posterHashes[i])||new Set(ctx.assets.map(a=>a.id)).size!==ctx.assets.length)throw Error("POSTER_NOT_VERIFIED");
 return {query:"mutation Schedule($input: CreatePostInput!) { createPost(input:$input) { __typename ... on PostActionSuccess { post { id channelId dueAt status text assets { id } } } ... on MutationError { message } } }",variables:{input:{channelId:DESTINATION.channelId,text:job.caption,schedulingType:"automatic",mode:"customScheduled",dueAt:new Date(job.dueAt).toISOString(),assets:ctx.assets.map(a=>({image:{id:a.id}})),metadata:{facebook:{type:"post"}},saveToDraft:false}}};
}
export function verifyReceipt(response,request){
 const p=response?.data?.createPost?.post, x=request?.variables?.input;
 if(response?.errors?.length||response?.data?.createPost?.__typename!=="PostActionSuccess"||!id(p?.id)||!x||p.channelId!==x.channelId||p.text!==x.text||p.status!=="scheduled"||!Number.isFinite(Date.parse(p.dueAt))||Date.parse(p.dueAt)!==Date.parse(x.dueAt)||JSON.stringify(p.assets?.map(a=>a.id))!==JSON.stringify(x.assets.map(a=>a.image.id)))return {state:"UNCERTAIN",retry:false};
 return {state:"SCHEDULED",id:p.id,retry:false};
}

