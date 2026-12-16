import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {schedulerModeOf} from '../../scheduler-capability.mjs';
import {scheduleWindow,queueChange,calendarLabel,directFeedBody} from '../../internal-publish-policy.mjs';
import {createProvider} from '../../supabase/functions/fanpage-publish-live-v45/meta.js';
import {preflight,PAGE} from '../../supabase/functions/fanpage-publish-live-v45/policy.js';
const now=Date.parse('2026-12-08T11:22:00Z'),at=now/1000;
test('root and backend policies identical',()=>assert.equal(readFileSync(new URL('../../internal-publish-policy.mjs',import.meta.url),'utf8'),readFileSync(new URL('../../supabase/functions/fanpage-publish-live-v45/internal-publish-policy.mjs',import.meta.url),'utf8')));
for(const [delta,phase,ok] of [[0,'queue',true],[63,'queue',true],[1200,'queue',true],[-1,'queue',false],[75*86400,'queue',true],[75*86400+1,'queue',false],[0,'dispatch',true],[-60,'dispatch',true],[-900,'dispatch',true],[-901,'dispatch',false],[1,'dispatch',false]])test('time '+phase+' '+delta,()=>assert.equal(scheduleWindow(at+delta,now,phase),ok));
const q={state:'queued',reason:'INTERNAL_QUEUE',attempts:0,remote_id:null,photo_ids:[]};
for(const [name,job,expected] of [['new',null,'create'],['queued',q,'update'],['remote',{...q,remote_id:'1_2'},'blocked'],['photos',{...q,photo_ids:['12']},'blocked'],['legacy',{...q,reason:null},'blocked'],['attempted',{...q,attempts:1},'blocked'],...['reserved','sending','scheduled','uncertain','published','cancelled','blocked'].map(state=>[state,{...q,state},'blocked'])])test('queue '+name,()=>assert.equal(queueChange(job),expected));
test('calendar cannot mistake approved for queued',()=>{assert.equal(calendarLabel('approved',new Date(now+60000).toISOString(),null,now),'Đã duyệt · chưa vào hàng đợi');assert.equal(calendarLabel('approved',new Date(now-60000).toISOString(),null,now),'Quá giờ · chưa vào hàng đợi');assert.equal(calendarLabel('approved',new Date(now+60000).toISOString(),q,now),'Đã đặt lịch');assert.equal(calendarLabel('approved',new Date(now-60000).toISOString(),{state:'uncertain'},now),'Cần đối soát · không đăng lại')});
test('direct body does not create a remote schedule',()=>{const b=directFeedBody('QA',['123','456']);assert.equal(b.get('published'),'true');assert.equal(b.has('scheduled_publish_time'),false);assert.deepEqual(JSON.parse(b.get('attached_media')),[{media_fbid:'123'},{media_fbid:'456'}]);assert.throws(()=>directFeedBody('QA',['123','123']))});
test('provider publication is not independent public visibility proof',()=>{for(const [status,job] of [['published',null],['approved',{state:'published'}],['published',{state:'published',permalink:'https://www.facebook.com/mock'}]])assert.equal(calendarLabel(status,new Date(now).toISOString(),job,now),'Meta đã đăng · chưa xác minh công khai');assert.equal(queueChange({...q,state:'published'}),'blocked');});
const photos=[{blob:new Blob([new Uint8Array(32)],{type:'image/png'})}];
function fixture({failRead=false,legacy=false,preflightCollision=false}={}){
 const calls=[],stages=[],page='987654321',id=page+'_123',publishAt=legacy?at+3600:at;
 const fetcher=async(url,options)=>{const p=new URL(url).pathname,method=options.method;calls.push({p,method,body:options.body});
 let d;
 if(method==='POST'&&p.endsWith('/photos'))d={id:'111'};
 else if(method==='POST'&&p.endsWith('/feed'))d={id};
 else if(p.endsWith('/'+id)){if(failRead)throw Error('simulated read failure');d={id,message:'QA caption',is_published:!legacy,scheduled_publish_time:legacy?publishAt:undefined,created_time:new Date(now).toISOString(),permalink_url:'https://www.facebook.com/'+id,attachments:{data:[{target:{id:'111'}}]}};}
 else if(p.endsWith('/scheduled_posts'))d={data:preflightCollision?[{id,message:'QA caption'}]:[]};
 else if(p.endsWith('/published_posts'))d={data:[]};
 else d={id:page};
 return new Response(JSON.stringify(d),{status:200,headers:{'content-type':'application/json'}});
 };
 const provider=createProvider({page,token:'mock',environment:'preview',writeEnabled:true,fetcher,clock:()=>now});
 return {calls,stages,provider,context:{message:'QA caption',at:publishAt,photos,internal:!legacy},stage:async s=>stages.push(s)};
}
test('direct due-time post verified by reading exact photo and message',async()=>{const f=fixture();assert.equal((await f.provider.preflight(f.context)).state,'clear');const r=await f.provider.schedule(f.context,f.stage);assert.equal(r.state,'published');assert.equal(r.id,'987654321_123');const feed=f.calls.find(c=>c.method==='POST'&&c.p.endsWith('/feed'));assert.equal(feed.body.get('published'),'true');assert.equal(feed.body.has('scheduled_publish_time'),false);assert.equal(f.stages.length,2)});
test('future internal schedule makes no provider writes',async()=>{const f=fixture();await assert.rejects(f.provider.schedule({...f.context,at:at+1},f.stage));assert.equal(f.calls.length,0)});
test('late beyond grace makes no provider writes',async()=>{const f=fixture();await assert.rejects(f.provider.schedule({...f.context,at:at-901},f.stage));assert.equal(f.calls.length,0)});
test('uncertain read never reports success or retries feed',async()=>{const f=fixture({failRead:true});const r=await f.provider.schedule(f.context,f.stage);assert.equal(r.state,'uncertain');assert.equal(f.calls.filter(c=>c.method==='POST'&&c.p.endsWith('/feed')).length,1);assert.equal(f.stages.at(-1).state,'uncertain')});
test('legacy schedule remains remote',async()=>{const f=fixture({legacy:true});const r=await f.provider.schedule(f.context,f.stage);assert.equal(r.state,'scheduled');const body=f.calls.find(c=>c.method==='POST'&&c.p.endsWith('/feed')).body;assert.equal(body.get('published'),'false');assert.equal(body.get('scheduled_publish_time'),String(at+3600))});
test('collision gate remains active',async()=>{const f=fixture({preflightCollision:true});assert.equal((await f.provider.preflight(f.context)).state,'collision');assert.equal(f.calls.some(c=>c.method==='POST'),false)});
test('preview cannot write to production page',async()=>{let called=false;const p=createProvider({page:PAGE,token:'mock',environment:'preview',writeEnabled:true,fetcher:async()=>{called=true;throw Error('unexpected')},clock:()=>now});await assert.rejects(p.schedule({message:'QA',at,photos,internal:true},async()=>{}));assert.equal(called,false)});
test('server capability is explicit and malformed or future values fail closed',()=>{const base={settings:{auto_enabled:true},items:[]};assert.equal(schedulerModeOf(base),'legacy');assert.equal(schedulerModeOf({...base,scheduler_mode:'internal_v1'}),'internal');for(const x of [null,{}, {...base,scheduler_mode:'v2'}, {...base,scheduler_mode:null}, {...base,settings:{auto_enabled:'true'}}])assert.equal(schedulerModeOf(x),'unknown')});
test('calendar routes approved changes to the negotiated backend',()=>{const source=readFileSync(new URL('../../calendar.js',import.meta.url),'utf8');assert.match(source,/rescheduleApproved\(item,scheduled_at\)/);assert.match(source,/schedulerMode\(\)==="legacy"&&rescheduleLegacyApproved/);const app=readFileSync(new URL('../../app.js',import.meta.url),'utf8');assert.match(app,/publishCall\("reschedule_queue"/);assert.doesNotMatch(app,/\?metricoolHandoff\(|Gửi trực tiếp qua Meta App cũ|auto-queue-v45/);assert.match(app,/Luồng chuyển lịch cũ đã ngừng/);assert.match(app,/schedulerMode==="internal"&&ownerOverride/);assert.match(app,/expected_scheduler_mode:"internal_v1"/);});

test("candidate blocks queued legacy jobs before any provider preflight, but keeps remote reconciliation",()=>{const s=readFileSync(new URL('../../supabase/functions/fanpage-publish-live-v45/index.ts',import.meta.url),'utf8');assert.match(s,/async function send\(j:any\)\{[\s\S]*?if\(j.reason!==INTERNAL_REASON\)[\s\S]*?LEGACY_QUEUE_REVIEW_ONLY[\s\S]*?let context/);assert.match(s,/async function reconcile\(j:any\)/);assert.match(s,/provider\.lookup\(job\)/);});

import {validWarningApprovalNote,ownerApprovalPolicy} from '../../supabase/functions/fanpage-publish-live-v45/approval.js';
test('WARNING requires an actual owner reason, not a recovery marker',()=>{const prefix='[OWNER_OVERRIDE WARNING] ';for(const note of [null,'unprefixed explanation',prefix,prefix+'[OWNER_RECONFIRMED_QUEUE]',prefix+'[OWNER_RECONFIRMED_QUEUE] short'])assert.equal(validWarningApprovalNote(note),false);assert.equal(validWarningApprovalNote(prefix+'[OWNER_RECONFIRMED_QUEUE] verified content and image'),true);assert.equal(validWarningApprovalNote(prefix+'verified content and image'),true);assert.equal(ownerApprovalPolicy('FAIL',true).allowed,false);});

test('old publishing module delegates exclusively to internal UI',()=>{const s=readFileSync(new URL('../../publish-live-v45.js',import.meta.url),'utf8');assert.match(s,/export \{livePublishing\} from '\.\/publish-live-internal\.js'/);assert.doesNotMatch(s,/queue_approved|Gửi qua Meta/);});

test('cutover capability gates new internal scheduling and legacy claims',()=>{const s=readFileSync(new URL('../../supabase/functions/fanpage-publish-live-v45/index.ts',import.meta.url),'utf8');assert.match(s,/async function cutoverReady/);assert.match(s,/t\.tginitdeferred/);assert.match(s,/scheduler_mode:\(await cutoverReady\(tx\)\)\?"internal_v1":"internal_blocked"/);assert.match(s,/cfg\.auto_enabled&&ready/);assert.match(s,/if\(b\.action==="claim_metricool_handoff"\)throw Error\("LEGACY_HANDOFF_CLOSED"\)/);assert.doesNotMatch(s,/INSERT INTO fanpage_publish_v45\.metricool_handoffs/);assert.equal(schedulerModeOf({settings:{auto_enabled:true},items:[],scheduler_mode:'internal_blocked'}),'unknown');});
