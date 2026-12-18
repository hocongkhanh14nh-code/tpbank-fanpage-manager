// Mock-only provider routing and reconciliation policy. No network or database mutations.
const id=x=>typeof x==="string"&&/^[0-9a-f]{24}$/i.test(x);
const stop=reason=>({state:"BLOCKED",reason});
export function selectRoute(job,ctx){
 if(ctx?.mode!=="mock")return stop("LIVE_DISABLED");
 if(ctx.ownerActive!==true||ctx.ownerRole!=="owner"||ctx.approved!==true)return stop("OWNER_APPROVAL_REQUIRED");
 if(ctx.releaseGate!==true||ctx.metaWorkerFilterVerified!==true||ctx.sharedLockVerified!==true)return stop("CUTOVER_NOT_READY");
 if(!job?.contentId||!job.approvalId||job.approvalId!==ctx.latestApprovalId||job.snapshotHash!==ctx.currentSnapshotHash)return stop("STALE_APPROVAL");
 if(!["new","existing"].includes(job.kind))return stop("UNKNOWN_JOB_KIND");
 // Existing queued, published, or ambiguous jobs retain their original route.
 if(job.kind==="existing")return {state:"KEEP_EXISTING",provider:job.provider??"meta"};
 if(ctx.anyOpenJob!==false||ctx.anyUncertainHistory!==false||ctx.legacyHandoff!==false)return stop("EXISTING_ROUTE");
 if(ctx.bufferReady!==true||ctx.writeVerified!==true||ctx.queueComplete!==true||ctx.calendarConflict!==false)return stop("BUFFER_NOT_READY");
 if(!Number.isSafeInteger(ctx.pending)||!Number.isSafeInteger(ctx.reservations)||ctx.pending<0||ctx.reservations<0||ctx.pending+ctx.reservations>=10)return stop("QUEUE_FULL_OR_UNKNOWN");
 return {state:"RESERVE",provider:"buffer",key:job.contentId};
}
export function reconcileBuffer(job,receipt){
 if(job?.provider!=="buffer"||!id(job.remoteId)||receipt?.id!==job.remoteId||receipt.channelId!==job.channelId||receipt.snapshotHash!==job.snapshotHash)return {state:"uncertain",retry:false,release:false};
 if(receipt.status==="sent"&&typeof receipt.externalLink==="string"&&/^https:\/\/(?:www\.|m\.)?facebook\.com\//.test(receipt.externalLink))return {state:"published_unverified",retry:false,release:false};
 if(receipt.status==="scheduled"&&receipt.dueAt===job.dueAt)return {state:"scheduled",retry:false,release:false};
 // Remote missing/error is not evidence of cancellation. Require confirmed provider deletion AND complete readback.
 if(job.state==="cancel_requested"&&receipt.deletedConfirmed===true&&receipt.readbackComplete===true&&receipt.absent===true&&receipt.publicationExcluded===true)return {state:"cancelled",retry:false,release:true};
 return {state:"uncertain",retry:false,release:false};
}
export function retryDecision(job){
 if(!job)return "BLOCK";
 if(job.provider!=="buffer")return "KEEP_META";
 if(job.state==="reserved"&&job.attempts===0&&job.remoteId==null&&job.writeStarted===false)return "RECHECK_ONLY";
 return "NO_REPLAY";
}
