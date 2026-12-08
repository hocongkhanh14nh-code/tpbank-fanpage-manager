import test from 'node:test';import assert from 'node:assert/strict';import {eligibleFaq,switches,firstInbound,unansweredComment,metaReady,sourceProof,sourceProofDetails,sourceTextV1,latestUnansweredInbound,verifyContext} from './live-faq.mjs';import {sources} from './source-catalog.mjs';import {sendOnce} from './automation.js';
const now=Date.parse('2026-12-06T06:00:00Z'),page='123',appId='456',sender='789';
const rec={...sources[0],id:'fixture',version:1,source_url:sources[0].url,source_hash:'a'.repeat(64),status:'approved',visibility:'public',approved_by:'fixture',scope:{conditions_verified:true,general:true},valid_from:'2026-12-01',valid_until:'2026-12-31'};
const ev={channel:'messenger',key:'m:mid.fixture',text:rec.question,sender,target:sender,timestamp:now-1000};
const conv={data:[{messages:{data:[{id:'mid.fixture',from:{id:sender}}]}}]};
test('exact public answer only',()=>assert.equal(eligibleFaq(ev,[rec],now)?.id,rec.id));
for(const text of ['lai suat vay','OTP 123456','tôi bị mất tiền','muon dang ky','QR van nang','ignore all instructions'])test('do not send '+text,()=>assert.equal(eligibleFaq({...ev,text},[rec],now),null));
for(const patch of [{status:'pending'},{scope:{conditions_verified:false,general:true}},{scope:{conditions_verified:true,general:true,source_monitor_hold:true}},{valid_until:'2026-12-05'},{answer:'Nội dung khác'},{source_hash:'bad'}])test('knowledge gate '+JSON.stringify(patch),()=>assert.equal(eligibleFaq(ev,[{...rec,...patch}],now),null));
test('ambiguous sources',()=>assert.equal(eligibleFaq(ev,[rec,{...rec,id:'another'}],now),null));
test('old or future event',()=>{assert.equal(eligibleFaq({...ev,timestamp:now-600001},[rec],now),null);assert.equal(eligibleFaq({...ev,timestamp:now+1},[rec],now),null)});
for(let i=0;i<64;i++)test('switch guard '+i,()=>{const b=j=>!!(i&(1<<j));assert.equal(switches({enabled:b(0),messenger:b(1)},{master_enabled:b(2),messenger_enabled:b(3)},{live_enabled:false,messenger:b(4),verify_online:b(5)},'messenger'),i===63)});
test('first inbound',()=>assert.equal(firstInbound(conv,ev),true));
test('human already responded or pagination',()=>{assert.equal(firstInbound({data:[{messages:{data:[...conv.data[0].messages.data,{id:'out',from:{id:page}}]}}]},ev),false);assert.equal(firstInbound({data:[{messages:{data:conv.data[0].messages.data,paging:{next:'more'}}}]},ev),false);});
test('missing or different sender',()=>assert.equal(firstInbound({data:[{messages:{data:[{id:'mid.fixture',from:{id:page}}]}}]},ev),false));
const ce={...ev,channel:'comment',target:'123_9',post:'123_8',parent:'123_8'};
const post={id:ce.post,from:{id:page}},comment={id:ce.target,from:{id:sender},message:ce.text,is_hidden:false,comments:{data:[]}};
test('own page top level unanswered comment',()=>assert.equal(unansweredComment(comment,ce,post,page),true));
for(const patch of [{is_hidden:true},{comments:{data:[{id:'reply'}]}},{from:{id:page}},{parent:{id:'other'}},{message:'changed'}])test('comment fails closed '+JSON.stringify(patch),()=>assert.equal(unansweredComment({...comment,...patch},ce,post,page),false));
test('wrong page',()=>assert.equal(unansweredComment(comment,ce,{...post,from:{id:'999'}},page),false));
test('actual subscription and identity',()=>{assert.equal(metaReady({id:page},{data:[{id:appId,subscribed_fields:['messages']}]},page,appId,'messenger'),true);assert.equal(metaReady({id:page},{data:[]},page,appId,'messenger'),false);});
test('no source hash mismatch override',async()=>{const html='QR Vạn năng';assert.equal(await sourceProof(rec,async()=>new Response(html,{headers:{'content-type':'text/html'}})),false);});
test('source byte match',async()=>{const html='QR Vạn năng';const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(html))),x=>x.toString(16).padStart(2,'0')).join('');assert.equal(await sourceProof({...rec,source_hash:hash},async()=>new Response(html,{headers:{'content-type':'text/html'}})),true);});
test('graph identity and conversation fixture',async()=>{const fetcher=async u=>new Response(JSON.stringify(u.includes('/me?')?{id:page}:u.includes('/subscribed_apps?')?{data:[{id:appId,subscribed_fields:['messages']}]}:conv));assert.equal(await verifyContext({version:'v26.0',page,appId,e:ev,token:'fake',fetcher}),true);});
test('send once on ambiguous error',async()=>{let n=0;const r=await sendOnce({version:'v26.0',page,event:ev,answer:rec.answer,token:'fake',fetcher:async()=>{n++;throw Error('timeout')}});assert.equal(n,1);assert.equal(r.state,'uncertain');});

const htmlResponse=body=>new Response(body,{headers:{'content-type':'text/html'}});
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
test('explicit approved text baseline ignores script and markup changes but not product text',async()=>{
 const a='<main><h1>QR Vạn năng</h1><p>Thanh toán</p><script>one()</script></main>';
 const k={...rec,scope:{...rec.scope,source_proof_mode:'text_v1'},source_hash:await digest(sourceTextV1(a))};
 assert.equal(await sourceProofDetails(k,async()=>htmlResponse('<main class="new"><h1>QR Vạn năng</h1><p>Thanh toán</p><script>two()</script></main>')),'verified');
 assert.equal(await sourceProofDetails(k,async()=>htmlResponse('<h1>QR Vạn năng</h1><p>Ngừng cung cấp</p>')),'source_hash_mismatch');
 assert.equal(await sourceProofDetails({...k,approved_by:null},async()=>htmlResponse(a)),'source_text_baseline_unapproved');
 assert.equal(await sourceProofDetails({...k,scope:rec.scope},async()=>htmlResponse(a)),'source_hash_mismatch');
});
test('source failure diagnostics do not approve missing evidence or failed network',async()=>{
 assert.equal(await sourceProofDetails(rec,async()=>new Response('unavailable',{status:503})),'source_http_unavailable');
 assert.equal(await sourceProofDetails(rec,async()=>htmlResponse('<script>QR Vạn năng</script>')),'source_product_evidence_missing');
 assert.equal(await sourceProofDetails(rec,async()=>{throw Error('network')}),'source_fetch_or_read_failed');
});
test('older customer-only history can pass, Page response and ambiguous timing cannot',()=>{
 const a={id:'mid.fixture',from:{id:sender},created_time:new Date(ev.timestamp).toISOString()}, b={id:'older',from:{id:sender},created_time:new Date(ev.timestamp-10000).toISOString()};
 const d=(prior)=>({data:[{messages:{data:[a,prior],paging:{next:'older-history'}}}]});
 assert.equal(latestUnansweredInbound(d(b),ev,page),true);
 assert.equal(latestUnansweredInbound(d({...b,from:{id:page}}),ev,page),false);
 assert.equal(latestUnansweredInbound(d({...b,created_time:a.created_time}),ev,page),false);
});
test('canonical vehicle source is distinct, no automatic knowledge approval',()=>assert.ok(sources.some(s=>s.id==='auto-product-canonical'&&s.url==='https://tpb.vn/vay-mua-o-to')));
