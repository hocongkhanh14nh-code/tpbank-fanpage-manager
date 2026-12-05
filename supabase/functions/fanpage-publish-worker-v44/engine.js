// Provider-independent durable worker. Repository must commit reservation before calling execute.
// No automatic replay of a potentially accepted Meta write.
export async function processOne({repo,provider,clock=()=>Date.now()}){
 const job=await repo.reserveNext();if(!job)return {state:"idle"};
 let context;
 try{context=await repo.prepare(job);if(!context||context.ok!==true){await repo.block(job,context?.reason||"PRECHECK_FAILED");return {state:"blocked"}}
  const r=await provider.preflight(context);if(r.state!=="clear"){await repo.block(job,"META_COLLISION_OR_UNVERIFIED");return {state:"blocked"}}
  if(context.at-Math.floor(clock()/1000)<720){await repo.block(job,"SCHEDULE_WINDOW");return {state:"blocked"}}
 }catch{await repo.block(job,"PRECHECK_FAILED");return {state:"blocked"}}
 // Mark sending durably and recheck kill switch, owner, approval snapshot, lease and account.
 if(!await repo.markSending(job,context))return {state:"blocked"};
 try{
  const result=await provider.schedule(context,stage=>repo.recordStage(job,stage));
  if(result.state!=="scheduled"||!result.id){await repo.uncertain(job,result.id||null,"META_UNCERTAIN");return {state:"uncertain"}}
  if(!await repo.confirmScheduled(job,result.id))throw Error("LOCAL_COMMIT_UNCERTAIN");
  return {state:"scheduled",id:result.id};
 }catch{
  await repo.uncertain(job,null,"WRITE_OR_COMMIT_UNCERTAIN");
  return {state:"uncertain"};
 }
}
export async function reconcileOne({repo,provider,job}){
 // Reconciliation never creates or retries a post.
 try{
  const remote=await provider.lookup(job);
  if(!remote||!["scheduled","published","cancelled"].includes(remote.state)){
   await repo.noteUncertain(job,"REMOTE_UNVERIFIED");return {state:"uncertain"};
  }
  if(!await repo.applyVerified(job,remote))return {state:"stale"};
  return {state:remote.state};
 }catch{await repo.noteUncertain(job,"READ_FAILED");return {state:"uncertain"}}
}
export async function cancelOne({repo,provider,job}){
 // Require a known, verified post ID; never delete a matching-time candidate.
 const locked=await repo.reserveCancel(job);if(!locked)return {state:"blocked"};
 try{
  const remote=await provider.lookup(locked);
  if(remote?.state==="published"){
   await repo.applyVerified(locked,remote);return {state:"published"};
  }
  if(remote?.state!=="scheduled"||remote.id!==locked.remote_id){
   await repo.noteUncertain(locked,"CANCEL_TARGET_UNVERIFIED");return {state:"uncertain"};
  }
  const result=await provider.cancel(locked);
  if(result?.state!=="cancelled"||result.id!==locked.remote_id){
   await repo.noteUncertain(locked,"CANCEL_UNVERIFIED");return {state:"uncertain"};
  }
  if(!await repo.applyVerified(locked,result))throw Error("LOCAL_COMMIT_UNCERTAIN");
  return {state:"cancelled"};
 }catch{await repo.noteUncertain(locked,"CANCEL_UNCERTAIN");return {state:"uncertain"}}
}
