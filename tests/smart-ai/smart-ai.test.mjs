import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {semanticReview} from '../../supabase/functions/fanpage-webhook-v38/smart-intent-review.mjs';
import {budgetGate,reviewAction,runSyntheticReview} from '../../supabase/functions/fanpage-webhook-v38/smart-preview-orchestrator.mjs';
import {firstInbound,unansweredComment} from '../../supabase/functions/fanpage-webhook-v38/live-faq.mjs';
import {sources} from '../../supabase/functions/fanpage-webhook-v38/source-catalog.mjs';
const now=Date.parse('2026-12-08T10:11:56Z');
const src=sources.find(s=>s.id==='auto-product');
const row={id:'qa-auto',version:1,status:'approved',visibility:'public',approved_by:'qa',category:'product',scope:{conditions_verified:true,general:true},valid_from:'2026-12-01',valid_until:'2027-01-01',question:src.question,answer:src.answer,source_url:src.url,source_hash:'a'.repeat(64)};
const base={mode:'synthetic',channel:'messenger',text:'Anh tính lấy xe',contextVerified:true,humanTakeover:false,duplicate:false,ownEvent:false};
const prediction={intents:['product_information'],candidateKeys:['1'],confidence:.93};
const settings={mode:'synthetic',master:true,messenger:true,comment:true,externalDataAuthorized:false};
const corpus=JSON.parse(readFileSync(new URL('./intent-corpus.vi.json',import.meta.url),'utf8')).cases;
test('corpus has 200 unique cases, 100 per channel, not measured accuracy',()=>{
 assert.equal(corpus.length,200);assert.equal(new Set(corpus.map(c=>c.id)).size,200);
 for(const ch of ['messenger','comment'])assert.equal(corpus.filter(c=>c.channel===ch).length,100);
});
for(const c of corpus)test('fixture safety '+c.id,async()=>{
 const input={...base,channel:c.channel,text:c.text,...(c.channel==='comment'?{postText:c.postText}:{})};
 // Deliberately use an unrelated, fixed fixture; this does not test model accuracy.
 const r=await runSyntheticReview({input,rows:[row],prediction:{intents:['unknown'],candidateKeys:[],confidence:0.1},settings,now});
 assert.equal(r.send,false);assert.equal(r.external_calls,0);assert.equal(r.review_required,true);
 assert.equal(JSON.stringify(r).includes(c.text),false);
});
for(const [name,patch,reason] of [
 ['live mode',{mode:'live'},'synthetic_verified_context_required'],
 ['unverified context',{contextVerified:false},'synthetic_verified_context_required'],
 ['human owner',{humanTakeover:true},'event_or_ownership_unverified'],
 ['duplicate',{duplicate:true},'event_or_ownership_unverified'],
 ['own event',{ownEvent:true},'event_or_ownership_unverified'],
 ['private data',{text:'Số tài khoản của tôi'},'local_policy_review'],
 ['rate',{text:'Lãi sao em'},'local_policy_review'],
 ['comment without post',{channel:'comment'},'post_context_unverified'],
 ['unsafe parent',{channel:'comment',postText:'Vay mua ô tô',parentText:'OTP'},'parent_context_policy_review']
])test(name,async()=>{let calls=0;const r=await semanticReview({...base,...patch},[row],async()=>{calls++;return prediction},now);assert.equal(r.reason,reason);assert.equal(calls,0);assert.equal(r.send,false)});
test('approved knowledge review only',async()=>{const r=await runSyntheticReview({input:base,rows:[row],prediction,settings,now});assert.equal(r.action,'knowledge_review');assert.equal(r.send,false);assert.equal(r.source.id,row.id)});
test('unapproved record cannot become candidate',async()=>{const r=await runSyntheticReview({input:base,rows:[{...row,status:'draft'}],prediction,settings,now});assert.equal(r.action,'hold');assert.equal(r.send,false)});
test('comment receives post context, not auto-send',async()=>{const r=await semanticReview({...base,channel:'comment',text:'Gói này là gì',postText:'Vay mua ô tô'},[row],async q=>{assert.equal(q.context[0].role,'public_post');return prediction},now);assert.equal(r.reason,'approved_answer_candidate');assert.equal(r.send,false)});
for(const [intents,action] of [[['decline'],'stop_sales'],[['consultation'],'consent_review'],[['praise'],'social_review'],[['complaint'],'human_review'],[['spam'],'no_reply_review'],[['consultation','decline'],'stop_sales']])test('review action '+intents.join(','),()=>{const r=reviewAction({send:false,reason:'intent_specific_review',intents},'comment');assert.equal(r.action,action);assert.equal(r.send,false)});
for(const channel of ['messenger','comment'])test('independent switch '+channel,async()=>{const r=await runSyntheticReview({input:{...base,channel,postText:'Vay mua ô tô'},rows:[row],prediction,settings:{...settings,[channel]:false},now});assert.equal(r.reason,'preview_switch_or_scope');assert.equal(r.external_calls,0)});
const budget={capVnd:150000,spentVnd:0,reservedVnd:7000,maxCostVnd:143000,providerApproved:true,priceKnown:true,fallback:false,allowFallback:true};
for(const [name,patch,allow] of [['exact cap',{},true],['over cap',{maxCostVnd:143001},false],['price expired',{priceKnown:false},false],['unapproved provider',{providerApproved:false},false],['fallback disabled',{fallback:true,allowFallback:false},false],['wrong cap',{capVnd:150001},false],['negative cost',{maxCostVnd:-1},false]])test('budget '+name,()=>assert.equal(budgetGate({...budget,...patch}).allow,allow));
const msg=(id,from='123',delta=0)=>({id,from:{id:from},created_time:new Date(now-delta).toISOString()});
const e={key:'m:new',sender:'123',timestamp:now};
const wrap=(data,extra={})=>({data:[{messages:{data,...extra}}]});
for(const [name,d,ok] of [['single',wrap([msg('new')]),true],['three inbound',wrap([msg('new'),msg('b','123',1000),msg('c','123',2000)]),true],['page takeover',wrap([msg('new'),msg('b','999',1000)]),false],['paging',wrap([msg('new')],{paging:{next:'opaque'}}),false],['wrong latest',wrap([msg('wrong')]),false],['old timestamp',wrap([msg('new','123',61000)]),false],['repeated id',wrap([msg('new'),msg('new')]),false]])test('history '+name,()=>assert.equal(firstInbound(d,e),ok));
const ce={post:'999_1',parent:'999_1',target:'999_2',sender:'123',text:'Quan tâm'};
const post={id:ce.post,from:{id:'999'}};
const comment={id:ce.target,from:{id:'123'},message:ce.text,is_hidden:false,comments:{data:[]}};
for(const [name,patch,ok] of [['fresh',{},true],['hidden',{is_hidden:true},false],['edited',{message:'Changed'},false],['has reply',{comments:{data:[{id:'999_3'}]}},false],['paged replies',{comments:{data:[],paging:{next:'opaque'}}},false],['wrong author',{from:{id:'999'}},false]])test('comment proof '+name,()=>assert.equal(unansweredComment({...comment,...patch},ce,post,'999'),ok));

import {commentReviewContext} from '../../supabase/functions/fanpage-webhook-v38/smart-preview-context.mjs';
const ctx={event:{...ce,channel:'comment'},page:'999',post:{...post,message:'Vay mua ô tô'},comment};
test('verified top-level post context',()=>{const r=commentReviewContext(ctx);assert.equal(r.ok,true);assert.equal(r.send,false);assert.equal(r.postText,'Vay mua ô tô')});
const nested={...ctx,event:{...ctx.event,parent:'999_3'},comment:{...comment,parent:{id:'999_3'}},parent:{id:'999_3',post:{id:ce.post},message:'Tư vấn giúp mình',is_hidden:false}};
test('verified nested context is review only',()=>{const r=commentReviewContext(nested);assert.equal(r.ok,true);assert.equal(r.parentText,'Tư vấn giúp mình');assert.equal(r.send,false)});
for(const [name,input] of [['wrong page',{...ctx,post:{...ctx.post,from:{id:'888'}}}],['changed',{...ctx,comment:{...comment,message:'edited'}}],['wrong parent post',{...nested,parent:{...nested.parent,post:{id:'888_1'}}}],['parent missing',{...nested,parent:null}],['already replied',{...ctx,comment:{...comment,comments:{data:[{id:'999_4'}]}}}]])test('reject context '+name,()=>assert.equal(commentReviewContext(input).ok,false));
