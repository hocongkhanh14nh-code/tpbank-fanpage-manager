import {test} from 'node:test';
import assert from 'node:assert/strict';
import {livePublishing} from '../../publish-live-internal.js';
const flatten=(a)=>a.flat(Infinity).filter(Boolean);
function el(tag,props={},...children){
 return {tag,props,textContent:props.text||'',children:flatten(children),append(...c){this.children.push(...flatten(c));},replaceChildren(...c){this.children=flatten(c);},querySelectorAll(tag){return this.children.flatMap(c=>[...(c.tag===tag?[c]:[]),...c.querySelectorAll(tag)]);}};
}
function texts(n){return [n.textContent,...n.children.flatMap(texts)].join('\n')}
const item={id:'fixture-1',updated_at:'2026-12-18T09:00:00Z'};
const job=(provider,state)=>({provider,state,id:'fixture-job',title:'Fixture',content_id:item.id,scheduled_at:'2030-12-18T10:00:00Z',attempts:1,remote_id:'fixture-remote'});
async function render(route,items=[],due=Date.now()+3600000,enabled=true){
 const gaps=[{id:item.id,title:'Fixture gap',updated_at:item.updated_at,scheduled_at:new Date(due).toISOString()}];
 const panel=livePublishing({el,item,call:async action=>{assert.equal(action,'status');return {active_provider:route,scheduler_mode:'internal_v1',settings:{auto_enabled:enabled},items,unqueued:gaps}}});
 await new Promise(r=>setImmediate(r));return texts(panel);
}
test('Meta route and historic schedule labels preserved',async()=>{const s=await render('meta',[job('meta','scheduled')]);assert.match(s,/Buffer chưa được kích hoạt/);assert.match(s,/Đã hẹn giờ Facebook/);assert.match(s,/Đăng ngay/);});
test('Buffer jobs labeled and no immediate publishing control',async()=>{const s=await render('buffer',[job('buffer','scheduled')]);assert.match(s,/Buffer đã nhận lịch/);assert.match(s,/Mã bài Buffer/);assert.doesNotMatch(s,/Đăng ngay/);});
test('Buffer published still not public verified',async()=>{const s=await render('buffer',[job('buffer','published')]);assert.match(s,/Buffer xác nhận đã đăng · chưa xác minh công khai/);});
test('Mixed history preserves Meta labels and current Buffer route',async()=>{const s=await render('buffer',[job('meta','scheduled'),job('buffer','scheduled')]);assert.match(s,/Đã hẹn giờ Facebook/);assert.match(s,/Buffer đã nhận lịch/);});
test('Buffer schedule under minimum has no scheduling or immediate control',async()=>{const s=await render('buffer',[],Date.now()+5*60000);assert.match(s,/ít nhất 21 phút/);assert.doesNotMatch(s,/Đăng ngay|Đặt lịch/);});
test('Older server does not falsely claim Buffer active',async()=>{const s=await render(undefined);assert.match(s,/Chưa xác nhận được kênh nhận lịch mới/);assert.doesNotMatch(s,/Buffer nhận lịch trước/);});

test('Buffer queued, reserved and sending do not falsely confirm receipt',async()=>{for(const [state,label] of [['queued','Đã duyệt · chờ chuyển lịch sang Buffer'],['reserved','Đang kiểm tra trước khi chuyển lịch'],['sending','Đang chuyển lịch sang Buffer']]){const s=await render('buffer',[{...job('buffer',state),remote_id:null}]);assert.match(s,new RegExp(label));assert.doesNotMatch(s,/Mã bài Buffer:/);}});
test('Pause warns existing Buffer schedules can still publish',async()=>{const s=await render('buffer',[job('buffer','scheduled')],Date.now()+3600000,false);assert.match(s,/Đã dừng chuyển bài mới/);assert.match(s,/lịch Buffer đã nhận vẫn có thể đăng/);});
