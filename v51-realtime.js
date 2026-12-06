// Preview-only Postgres Changes listener. No document/post bytes are transmitted.
// Protocol v1.0.0: https://supabase.com/docs/guides/realtime/protocol
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function createV51Realtime({url,publishableKey,getToken,onChange,onStatus=()=>{},Socket=globalThis.WebSocket}){
 let uid=null,ws=null,beat=0,retry=0,joinTimer=0,changeTimer=0,seq=0,ref=0,attempt=0,joinRef="",joined=false,lastToken="",pendingHeart=null,opening=false;
 const clear=()=>{clearInterval(beat);clearTimeout(retry);clearTimeout(joinTimer);clearTimeout(changeTimer);beat=retry=joinTimer=changeTimer=0;pendingHeart=null;};
 const visible=()=>!document.hidden&&navigator.onLine;
 function release(){clear();const old=ws;ws=null;joined=false;opening=false;lastToken="";if(old){old.onopen=old.onclose=old.onerror=old.onmessage=null;try{old.close(1000,"preview pause");}catch{}}}
 const topic=()=>uid?"realtime:v51-sync-"+uid:"";
 function send(event,payload,channel=topic(),join=joinRef){if(ws?.readyState!==1)return null;const id=String(++ref);ws.send(JSON.stringify({topic:channel,event,payload,ref:id,join_ref:join||null}));return id;}
 function signal(){clearTimeout(changeTimer);changeTimer=setTimeout(()=>{if(uid&&visible())onChange();},150);}
 function fallback(){seq++;release();onStatus("fallback");if(uid&&visible()&&Socket){const ms=Math.min(60000,2000*2**Math.min(attempt++,5));retry=setTimeout(connect,ms);}}
 async function connect(){
  if(!uid||!visible()||!Socket||ws||opening)return;
  const generation=++seq;opening=true;onStatus("connecting");
  let token;try{token=await getToken();}catch{if(generation===seq)fallback();return;}
  if(generation!==seq||!uid||!visible()){if(generation===seq)opening=false;return;}
  try{
   const u=new URL(url);if(u.protocol!=="https:"||u.username||u.password||!u.hostname.endsWith(".supabase.co"))throw Error("endpoint");
   u.protocol="wss:";u.pathname="/realtime/v1/websocket";u.search="";u.searchParams.set("apikey",publishableKey);u.searchParams.set("vsn","1.0.0");u.hash="";
   const socket=new Socket(u.href);ws=socket;opening=false;
   const active=()=>generation===seq&&ws===socket&&!!uid;
   joinTimer=setTimeout(()=>{if(active()&&!joined)fallback();},12000);
   socket.onopen=()=>{
    if(!active())return;
    const id=String(++ref);joinRef=id;lastToken=token;
    socket.send(JSON.stringify({topic:topic(),event:"phx_join",ref:id,join_ref:id,payload:{access_token:token,config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:["INSERT","UPDATE"].map(event=>({event,schema:"fanpage_v51_sync",table:"signals",filter:"owner_id=eq."+uid})),private:false}}}));
    beat=setInterval(async()=>{
     if(!active())return;if(pendingHeart){fallback();return;}
     try{const fresh=await getToken();if(!active())return;if(fresh!==lastToken){send("access_token",{access_token:fresh});lastToken=fresh;}pendingHeart=send("heartbeat",{},"phoenix",null);}catch{if(active())fallback();}
    },20000);
   };
   socket.onmessage=ev=>{
    if(!active()||typeof ev.data!=="string"||ev.data.length>50000)return;
    let msg;try{msg=JSON.parse(ev.data);}catch{return;}
    if(msg.event==="phx_reply"&&msg.topic==="phoenix"&&msg.ref===pendingHeart){pendingHeart=null;return;}
    if(msg.topic!==topic())return;
    if(msg.event==="phx_reply"&&msg.ref===joinRef){
     if(msg.payload?.status!=="ok"){fallback();return;}
     joined=true;clearTimeout(joinTimer);attempt=0;onStatus("connected");signal();return;
    }
    if(msg.event==="phx_error"||msg.event==="phx_close"||(msg.event==="system"&&msg.payload?.status==="error")){fallback();return;}
    if(!joined||msg.event!=="postgres_changes")return;
    const data=msg.payload?.data;
    if(data?.schema==="fanpage_v51_sync"&&data.table==="signals"&&["INSERT","UPDATE"].includes(data.type)&&data.record?.owner_id===uid)signal();
   };
   socket.onerror=()=>{if(active())fallback();};socket.onclose=()=>{if(active())fallback();};
  }catch{if(generation===seq)fallback();}
 }
 function start(id){if(!UUID.test(String(id??""))){stop();return;}if(uid===id){if(!ws&&!opening&&visible())connect();return;}stop();uid=id;attempt=0;if(visible())void connect();}
 function stop(){uid=null;seq++;release();onStatus("stopped");}
 function activity(){if(!uid)return;if(!visible()){seq++;release();onStatus("fallback");}else{if(!ws&&!opening){clearTimeout(retry);void connect();}signal();}}
 return {start,stop,activity,isConnected:()=>joined};
}
