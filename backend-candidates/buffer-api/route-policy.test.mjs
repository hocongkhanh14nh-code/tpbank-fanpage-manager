import {selectRoute,reconcileBuffer,retryDecision} from './route-policy.mjs';

export function runTests(selectRoute,reconcileBuffer,retryDecision){
 const j={kind:"new",contentId:"fixture",approvalId:"approval",snapshotHash:"hash"};
 const c={mode:"mock",ownerActive:true,ownerRole:"owner",approved:true,releaseGate:true,metaWorkerFilterVerified:true,sharedLockVerified:true,latestApprovalId:"approval",currentSnapshotHash:"hash",anyOpenJob:false,anyUncertainHistory:false,legacyHandoff:false,bufferReady:true,writeVerified:true,queueComplete:true,calendarConflict:false,pending:8,reservations:1};
 const results=[];const check=(name,a,b)=>{if(a!==b)throw Error(name+" failed");results.push(name)};
 check("new route",selectRoute(j,c).provider,"buffer");
 for(const [name,patch,reason] of [["live",{mode:"live"},"LIVE_DISABLED"],["member",{ownerRole:"member"},"OWNER_APPROVAL_REQUIRED"],["inactive",{ownerActive:false},"OWNER_APPROVAL_REQUIRED"],["old worker",{metaWorkerFilterVerified:false},"CUTOVER_NOT_READY"],["no lock",{sharedLockVerified:false},"CUTOVER_NOT_READY"],["stale",{latestApprovalId:"other"},"STALE_APPROVAL"],["open job",{anyOpenJob:true},"EXISTING_ROUTE"],["uncertain history",{anyUncertainHistory:true},"EXISTING_ROUTE"],["legacy",{legacyHandoff:true},"EXISTING_ROUTE"],["write unverified",{writeVerified:false},"BUFFER_NOT_READY"],["incomplete calendar",{queueComplete:false},"BUFFER_NOT_READY"],["collision",{calendarConflict:true},"BUFFER_NOT_READY"],["capacity",{pending:9,reservations:1},"QUEUE_FULL_OR_UNKNOWN"],["unknown capacity",{pending:null},"QUEUE_FULL_OR_UNKNOWN"]])check(name,selectRoute(j,{...c,...patch}).reason,reason);
 check("old job retains Meta",selectRoute({...j,kind:"existing",provider:"meta"},c).provider,"meta");
 const a={provider:"buffer",remoteId:"a".repeat(24),channelId:"channel",snapshotHash:"hash",dueAt:"2027-01-01T10:00:00Z",state:"scheduled"};
 const r={id:a.remoteId,channelId:a.channelId,snapshotHash:a.snapshotHash,dueAt:a.dueAt,status:"scheduled"};
 check("schedule readback",reconcileBuffer(a,r).state,"scheduled");
 check("wrong ID",reconcileBuffer(a,{...r,id:"b".repeat(24)}).state,"uncertain");
 check("changed time",reconcileBuffer(a,{...r,dueAt:"changed"}).state,"uncertain");
 check("published not public verified",reconcileBuffer(a,{...r,status:"sent",externalLink:"https://www.facebook.com/example/posts/1"}).state,"published_unverified");
 check("no proof of deletion",reconcileBuffer({...a,state:"cancel_requested"},{...r,status:"missing"}).release,false);
 check("confirmed deletion",reconcileBuffer({...a,state:"cancel_requested"},{...r,status:"missing",deletedConfirmed:true,readbackComplete:true,absent:true,publicationExcluded:true}).release,true);
 check("publication unknown",reconcileBuffer({...a,state:"cancel_requested"},{...r,status:"missing",deletedConfirmed:true,readbackComplete:true,absent:true}).release,false);
 check("prewrite recheck",retryDecision({provider:"buffer",state:"reserved",attempts:0,remoteId:null,writeStarted:false}),"RECHECK_ONLY");
 check("timeout no replay",retryDecision({provider:"buffer",state:"uncertain",attempts:1}),"NO_REPLAY");
 check("Meta unchanged",retryDecision({provider:"meta"}),"KEEP_META");
 return results;
}

console.log(runTests(selectRoute,reconcileBuffer,retryDecision));
