// Candidate integration: inject a pinned Supabase client after release approval.
// Subscribe only to an RLS-protected singleton; ignore payload and use authenticated list/snapshot APIs.
export function subscribeHubChanges(client,{canRead,refresh,onStatus=()=>{},schedule=setTimeout,cancel=clearTimeout,topic='knowledge-hub-v2-preview'}){
 if(!['knowledge-hub-v2-preview','knowledge-hub-v2-production'].includes(topic))throw Error('Unsupported knowledge topic');
 let disposed=false,timer=null,dirty=false,inFlight=false;
 function flush(){timer=null;if(disposed||inFlight||!dirty||!canRead())return;dirty=false;inFlight=true;let failed=false;Promise.resolve().then(()=>{if(disposed||!canRead()){dirty=true;return;}return refresh();}).catch(()=>{failed=true;dirty=true;if(!disposed)onStatus('refresh_failed');}).finally(()=>{inFlight=false;if(!disposed&&!failed&&dirty&&canRead()&&timer===null)timer=schedule(flush,500);});}
 function enqueue(){if(disposed)return;dirty=true;if(timer===null)timer=schedule(flush,500);}
 const schema=topic==='knowledge-hub-v2-preview'?'knowledge_hub_v2_preview_signal':'knowledge_hub_v2_prod_signal';
 const channel=client.channel(topic).on('postgres_changes',{event:'UPDATE',schema,table:'change_signal',filter:'id=eq.1'},enqueue).subscribe(status=>{if(disposed)return;onStatus(status);if(status==='SUBSCRIBED')enqueue();});
 return {resume(){if(dirty)enqueue();},dispose(){if(disposed)return;disposed=true;if(timer!==null)cancel(timer);timer=null;void client.removeChannel(channel);}};
}
