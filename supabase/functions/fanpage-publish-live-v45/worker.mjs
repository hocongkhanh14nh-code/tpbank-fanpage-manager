import {reconcileOne} from './remote-state.mjs';
import {bufferProvider,approvedStorage} from './buffer-provider.mjs';
import {createPostgresStore} from './postgres-foundation.mjs';
// Server-only entry. No route or timer is registered here. claim_job verifies the database switch.
export async function runServerTick({sql,storage,key,enabled=false}){
 if(enabled!==true)return {state:'disabled',reason:'LIVE_RELEASE_CLOSED'};
 const db=createPostgresStore(sql);
 const provider=bufferProvider({key,db});
 const reconciled=await reconcileOne(sql,provider);
 const result=await dispatch({db,provider,storage:approvedStorage(storage),clock:Date.now});
 return {...result,reconciled};
}
// A provider adapter MUST NOT retry mutations; db methods MUST be atomic and validate the lease.
export async function runBufferWorker({db,provider,storage,clock=Date.now,mode}){
 if(mode!=="mock"||provider?.kind!=="mock"||db?.kind!=="mock")return {state:"disabled",reason:"LIVE_RELEASE_CLOSED"};
 return dispatch({db,provider,storage,clock});
}
async function dispatch({db,provider,storage,clock}){
 const claim=await db.claim(clock());
 if(!claim)return {state:"idle"};
 const stop=async(reason)=>{const saved=await db.finish(claim,"blocked",reason);return saved?{state:"blocked",reason}:{state:"unresolved",reason:"FINAL_COMMIT_FAILED",retry:false}};
 let started=false;
 try{
  const job=await db.load(claim);
  if(!job?.approved||!job.snapshotCurrent||!job.ownerActive||job.provider!=="buffer")return await stop("STALE_APPROVAL");
  if(!["PASS","WARNING"].includes(job.compliance)||(job.compliance==="WARNING"&&!job.warningAck))return await stop("COMPLIANCE");
  if(!Number.isFinite(job.dueAt)||job.dueAt<clock()+900000)return await stop("SCHEDULE_TOO_CLOSE");
  const p=await provider.preflight(job);
  if(!p.exactDestination||!p.calendarComplete||p.collision||p.paused||!Number.isSafeInteger(p.limit)||p.limit<1||!Number.isSafeInteger(p.pending)||p.pending<0||!Number.isSafeInteger(p.reservations)||p.reservations<0||p.pending+p.reservations>=Math.min(p.limit,10))return await stop("PROVIDER_NOT_READY");
  if(!Array.isArray(job.images)||job.images.length<1||job.images.length>4)return await stop("IMAGES_REQUIRED");
  const images=[];
  for(const img of job.images){
   const bytes=await storage.readApproved(img,job);
   if(!bytes||bytes.sha256!==img.sha256||bytes.size<16||bytes.size>8388608||!["image/jpeg","image/png","image/webp"].includes(bytes.mimeType))return await stop("IMAGE_UNVERIFIED");
   images.push(bytes);
  }
  // Recheck authorization, current version, capacity and exclusive route immediately before any remote writes.
  if(!await db.startWrite(claim,job))return await stop("LEASE_OR_APPROVAL_CHANGED");
  started=true;
  const assetIds=[];
  for(const bytes of images){
   const receipt=await provider.upload(bytes);
   if(receipt?.status!=="ready"||receipt.sha256!==bytes.sha256||typeof receipt.id!=="string"||!receipt.id||assetIds.includes(receipt.id))throw Error("UPLOAD_UNVERIFIED");
   assetIds.push(receipt.id);
   if(!await db.recordAsset(claim,receipt.id,bytes.sha256))throw Error("ASSET_COMMIT_FAILED");
  }
  // No schedule call if approval, lease, or release gate changed during upload.
  if(provider.kind==='buffer'){
   const fresh=await provider.preflight(job);
   if(fresh.collision||fresh.pending>=fresh.limit)throw Error('CALENDAR_CHANGED');
  }
  if(!await db.beforeSchedule(claim,job))throw Error("SCHEDULE_GATE_CHANGED");
  const result=await provider.schedule(job,assetIds);
  if(typeof result?.id!=="string"||!result.id)throw Error("RECEIPT_UNVERIFIED");
  // Save the remote ID even if the subsequent readback fails.
  if(!await db.recordRemote(claim,result.id))throw Error("REMOTE_COMMIT_FAILED");
  const verified=await provider.readback(result.id,job,assetIds);
  if(!verified?.exact||verified.status!=="scheduled")throw Error("READBACK_UNVERIFIED");
  if(!await db.finish(claim,"scheduled","BUFFER_READBACK_VERIFIED"))throw Error("FINAL_COMMIT_FAILED");
  return {state:"scheduled",id:result.id};
 }catch{
  const state=started?"uncertain":"blocked";
  const reason=started?"REMOTE_OR_COMMIT_UNCERTAIN":"PRECHECK_FAILED";
  try{if(await db.finish(claim,state,reason))return {state,reason,retry:false}}catch{/* lease recovery must preserve ambiguity; never replay */}
  return {state:"unresolved",reason:"FINAL_COMMIT_FAILED",retry:false};
 }
}

