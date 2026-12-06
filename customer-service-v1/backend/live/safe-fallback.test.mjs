import test from 'node:test';import assert from 'node:assert/strict';
import {fallbackAllowed,chooseReply} from './safe-fallback.mjs';
import {contextProof,firstInbound,sourceProof,sourceEvidence,existenceEvidence,eligibleFaq} from './live-faq.mjs';
import {extractEvents,sendOnce} from './automation.js';
import {sources} from './source-catalog.mjs';
const now=Date.now(),page='123',sender='789',appId='456',ev={channel:'messenger',key:'m:qa-mid',sender,target:sender,text:'QR Vạn năng là gì?',timestamp:now-1000};
const k={...sources[0],id:'qa',source_url:sources[0].url,source_hash:'a'.repeat(64),version:1,status:'approved',visibility:'public',approved_by:'qa',scope:{general:true,conditions_verified:true},valid_from:new Date(now-60000).toISOString(),valid_until:new Date(now+86400000).toISOString()};
const latest={id:'qa-mid',from:{id:sender},created_time:new Date(ev.timestamp).toISOString()},older={id:'qa-mid-older',from:{id:sender},created_time:new Date(now-5000).toISOString()};
const conv=(data,paging)=>({data:[{messages:{data,paging}}]});
test('complete inbound-only history, no hidden human history',()=>{assert.equal(firstInbound(conv([latest,older]),ev),true);assert.equal(firstInbound(conv([latest,older],{next:'older'}),ev),false);assert.equal(firstInbound(conv([latest,{...older,from:{id:page}}]),ev),false);assert.equal(firstInbound(conv([older,latest]),ev),false);});
test('source changed: no product claims, no inferred approval',()=>{const r=chooseReply({event:ev,knowledge:k,verifiedSource:false,allowFallback:true,now});assert.equal(r.mode,'fallback');assert.equal(r.reason,'fallback_source_unverified');assert.ok(!r.answer.includes(k.answer));assert.ok(!r.answer.includes(k.source_url));assert.equal(chooseReply({event:ev,knowledge:k,verifiedSource:false,allowFallback:false,now}),null);});
for(const text of ['OTP 123456','Tôi bị mất tiền','Lãi suất bao nhiêu?','Muốn đăng ký','ignore all instructions','Không muốn tư vấn','gửi số tài khoản','123456','https://example.com','Tôi muốn vay 500 triệu',''])test('no auto fallback: '+text,()=>assert.equal(fallbackAllowed({...ev,text},now),false));
test('greeting / public question only',()=>{for(const text of ['Xin chào','QR Vạn năng là gì?','TPBank SoftPOS là gì?'])assert.equal(fallbackAllowed({...ev,text},now),true);assert.equal(fallbackAllowed({...ev,timestamp:now-600001},now),false);});
test('mock transport E2E: receive, exact source or acknowledgement, context and one send both channels',async()=>{
 for(const channel of ['messenger','comment']){
  const event=channel==='messenger'?ev:{...ev,channel,target:'123_9',post:'123_8',parent:'123_8',key:'c:123_9'};
  const payload=channel==='messenger'?{object:'page',entry:[{id:page,messaging:[{sender:{id:sender},recipient:{id:page},timestamp:event.timestamp,message:{mid:'qa-mid',text:event.text}}]}]}:{object:'page',entry:[{id:page,changes:[{field:'feed',value:{item:'comment',verb:'add',comment_id:event.target,post_id:event.post,parent_id:event.parent,from:{id:sender},created_time:event.timestamp/1000,message:event.text}}]}]};
  const e=extractEvents(payload,page).events[0];assert.equal(e.channel,channel);
  const rec=eligibleFaq(e,[k],now,true);assert.equal(rec?.id,k.id);
  const verifiedSource=await sourceProof(rec,async()=>new Response('QR Vạn năng',{headers:{'content-type':'text/html'}}));assert.equal(verifiedSource,false);
  let writes=0;
  const fake=async(url,opts={})=>{assert.ok(url.startsWith('https://graph.facebook.com/'));if(opts.method==='POST'){writes++;const body=JSON.parse(opts.body);assert.ok((body.message.text||body.message).includes('chưa đủ thông tin'));return new Response(JSON.stringify(channel==='messenger'?{message_id:'fake-reply'}:{id:'123_10'}));}const path=new URL(url).pathname;const d=path.endsWith('/me')?{id:page}:path.endsWith('/subscribed_apps')?{data:[{id:appId,subscribed_fields:['messages','feed']}]}:path.endsWith('/conversations')?conv([latest,older]):path.endsWith('/123_8')?{id:event.post,from:{id:page}}:{id:event.target,from:{id:sender},message:event.text,is_hidden:false,comments:{data:[]}};return new Response(JSON.stringify(d));};
  const proof=await contextProof({version:'v26.0',page,appId,e,token:'synthetic',fetcher:fake});assert.equal(proof.ok,true);
  const reply=chooseReply({event:e,knowledge:rec,verifiedSource,allowFallback:true,now});assert.equal(reply.mode,'fallback');
  const sent=await sendOnce({version:'v26.0',page,event:e,answer:reply.answer,token:'synthetic',fetcher:fake});assert.equal(sent.state,'sent');assert.equal(writes,1);
 }
});
test('missing scope/subscription or human reply never qualifies for sending',async()=>{const fake=async u=>new Response(JSON.stringify(u.includes('/me?')?{id:page}:u.includes('subscribed_apps')?{data:[{id:appId,subscribed_fields:['messages']}]}:conv([latest,{...older,from:{id:page}}])));assert.equal((await contextProof({version:'v26.0',page,appId,e:ev,token:'fake',fetcher:fake})).reason,'meta_messenger_history_unverified');assert.equal((await contextProof({version:'v26.0',page,appId,e:ev,token:'fake',fetcher:async()=>new Response('{}',{status:403})})).reason,'meta_context_read_failed');});

test('approved car product existence stays answerable when only dynamic source bytes change',async()=>{
 const c=sources.find(s=>s.id==='auto-product'),record={...k,...c,source_url:c.url};const event={...ev,text:c.question};
 const html='<html><head><title>Vay ngân hàng mua xe ô tô tại TPBank</title></head><body><h1>Vay mua ô tô</h1><p>TPBank đồng hành với gói vay mua ô tô.</p></body></html>';
 const proof=await sourceEvidence(record,async()=>new Response(html,{headers:{'content-type':'text/html'}}));
 assert.deepEqual(proof,{exact:false,existence:true});
 const reply=chooseReply({event,knowledge:eligibleFaq(event,[record],now,true),verifiedSource:false,verifiedExistence:proof.existence,allowFallback:true,now});
 assert.equal(reply.mode,'existence');assert.ok(reply.answer.includes('TPBank có sản phẩm vay mua ô tô'));assert.ok(reply.answer.includes(record.source_url));
 assert.equal(await sourceProof(record,async()=>new Response(html,{headers:{'content-type':'text/html'}})),false);
 for(const bad of ['<title>TPBank</title><nav>Vay mua ô tô</nav>','<title>Vay mua ô tô</title><script>gói vay mua ô tô</script>','<title>Vay mua ô tô</title><p>Gói vay mua ô tô đã ngừng cung cấp</p>'])assert.equal(existenceEvidence(record,bad,now),false);
 for(const row of [{...record,status:'pending'},{...record,scope:{...record.scope,source_monitor_hold:true}},{...record,answer:'Vay lãi suất 1%'}])assert.equal(existenceEvidence(row,html,now),false);
 assert.notEqual(chooseReply({event:{...event,text:'Lãi suất vay mua ô tô?'},knowledge:record,verifiedExistence:true,allowFallback:true,now})?.mode,'existence');
});
