// Candidate integration: inject a pinned Supabase client after release approval.
// No data is trusted from broadcast; use existing authenticated snapshot/list APIs.
export function subscribeHubChanges(client,{canRead,refresh,onStatus=()=>{},schedule=setTimeout,cancel=clearTimeout}){
 let disposed=false,timer=null,dirty=false,inFlight=false;
 function flush(){timer=null;if(disposed||inFlight||!dirty||!canRead())return;dirty=false;inFlight=true;let failed=false;Promise.resolve().then(()=>{if(disposed||!canRead()){dirty=true;return;}return refresh();}).catch(()=>{failed=true;dirty=true;if(!disposed)onStatus('refresh_failed');}).finally(()=>{inFlight=false;if(!disposed&&!failed&&dirty&&canRead()&&timer===null)timer=schedule(flush,500);});}
 function enqueue(){if(disposed)return;dirty=true;if(timer===null)timer=schedule(flush,500);}
 const channel=client.channel('knowledge-hub-v2-preview',{config:{private:true}}).on('broadcast',{event:'changed'},enqueue).subscribe(status=>{if(disposed)return;onStatus(status);if(status==='SUBSCRIBED')enqueue();});
 return {resume(){if(dirty)enqueue();},dispose(){if(disposed)return;disposed=true;if(timer!==null)cancel(timer);timer=null;void client.removeChannel(channel);}};
}
