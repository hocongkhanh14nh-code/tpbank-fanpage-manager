import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../v51-realtime.js",import.meta.url),"utf8");
const {createV51Realtime}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
globalThis.document={hidden:false};
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const uid="11111111-2222-4333-8444-555555555551",other="11111111-2222-4333-8444-555555555552";
let latest,changes=0,status=[];
class FakeSocket{
 constructor(url){this.url=url;this.readyState=0;this.sent=[];latest=this;}
 send(raw){this.sent.push(JSON.parse(raw));}
 close(){this.readyState=3;}
 emit(m){this.onmessage?.({data:JSON.stringify(m)});}
}
const client=createV51Realtime({url:"https://qa.supabase.co",publishableKey:"public-test-key",getToken:async()=>"test-jwt",onChange:()=>changes++,onStatus:s=>status.push(s),Socket:FakeSocket});
try{
 client.start(uid);await wait(0);assert.ok(latest);
 const socket=latest;assert.ok(socket.url.startsWith("wss://qa.supabase.co/realtime/v1/websocket?"));assert.ok(!socket.url.includes("test-jwt"));
 socket.readyState=1;socket.onopen();
 const join=socket.sent[0];assert.equal(join.event,"phx_join");assert.equal(join.payload.access_token,"test-jwt");
 assert.deepEqual(join.payload.config.postgres_changes.map(x=>[x.event,x.schema,x.table,x.filter]),["INSERT","UPDATE"].map(e=>[e,"fanpage_v51_sync","signals","owner_id=eq."+uid]));
 socket.emit({event:"phx_reply",topic:join.topic,ref:join.ref,payload:{status:"ok"}});await wait(180);assert.equal(client.isConnected(),true);assert.equal(changes,1);
 const event=(id,schema="fanpage_v51_sync")=>({topic:join.topic,event:"postgres_changes",payload:{data:{schema,table:"signals",type:"UPDATE",record:{owner_id:id,revision:2}}}});
 socket.emit(event(other));socket.emit(event(uid,"fanpage"));socket.emit({topic:join.topic,event:"broadcast",payload:{}});await wait(180);assert.equal(changes,1);
 socket.emit(event(uid));socket.emit(event(uid));await wait(180);assert.equal(changes,2);
 document.hidden=true;client.activity();assert.equal(socket.readyState,3);assert.equal(client.isConnected(),false);
 document.hidden=false;client.activity();await wait(0);assert.notEqual(latest,socket);
 const second=latest;second.readyState=1;second.onopen();const j=second.sent[0];
 second.emit({event:"phx_reply",topic:j.topic,ref:j.ref,payload:{status:"error"}});assert.equal(client.isConnected(),false);assert.equal(status.at(-1),"fallback");
}finally{client.stop();}
assert.equal(status.at(-1),"stopped");
console.log("PASS: realtime scoped subscription, foreign event rejection, debounce, reconnect, fail-closed fallback and cleanup (mock socket).");
