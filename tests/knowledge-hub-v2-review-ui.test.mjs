// Synthetic DOM and transport; no real accounts or source calls.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../customer-service-v1/integrated-knowledge-panel.mjs",import.meta.url),"utf8").replace(/^import .*;\r?\n/m,"").replace("export function makeIntegratedKnowledgePanel","function makeIntegratedKnowledgePanel");
const URLImpl=URL;
const fakeNode=(tag,text)=>({tag,textContent:text,children:[],hidden:false,disabled:false,checked:false,value:"",append(...x){this.children.push(...x)},prepend(...x){this.children.unshift(...x)},replaceChildren(...x){this.children=x},setAttribute(){}});
const rows=[{id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",hash:"a".repeat(64),version:3,question:"Fixture public question",answer:"Fixture public answer",url:"https://tpb.vn/fixture",sourceId:"deposit-product",status:"pending",isLatest:true}];
const ok=d=>({ok:true,status:200,json:async()=>({...d,scope:"integrated_knowledge_preview",sent:false,liveWrites:0})});
const denied=()=>({ok:false,status:401,json:async()=>({error:"expired"})});
function harness(handler){
 let epoch=1,expired=0;const calls=[];const fetcher=async(_url,o)=>{const b=JSON.parse(o.body);calls.push(b);return handler(b);};
 const factory=new Function("CONFIG","location","fetch","confirm","AbortSignal","URL",src+";return makeIntegratedKnowledgePanel;");
 const panel=factory({supabaseUrl:"https://fixture.invalid",publishableKey:"fixture-only"},{origin:"https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app"},fetcher,()=>true,{timeout:()=>undefined},URLImpl)({node:fakeNode,token:()=>"fixture-only",epoch:()=>epoch,onExpired:()=>{expired++;epoch++;}});
 return {panel,calls,get expired(){return expired},changeEpoch(){epoch++},get load(){return panel.box.children.find(x=>x.textContent==="Tải 9 nhóm tri thức")},get list(){return panel.box.children[4]},get controls(){return panel.box.children[5]}};
}
test("expired Owner session removes selection and never retries",async()=>{let first=true;const h=harness(()=>{if(first){first=false;return ok({rows})}return denied()});await h.load.onclick();assert.equal(h.list.children.length,1);await h.load.onclick();assert.equal(h.expired,1);assert.equal(h.list.children.length,0);assert.equal(h.controls.hidden,true);assert.equal(h.calls.length,2);assert.ok(h.calls.every(x=>x.action==="list"));});
test("late 401 from old epoch does not clear new session",async()=>{let release;const h=harness(()=>new Promise(r=>release=r));const work=h.load.onclick();h.changeEpoch();release(denied());await work;assert.equal(h.expired,0);assert.equal(h.calls.length,1);});
test("batch refresh does not approve and renders latest record",async()=>{const h=harness(b=>b.action==="refresh_batch"?ok({count:1,unchanged:false}):ok({rows}));await h.load.onclick();await h.controls.children.find(x=>x.textContent==="Làm mới tất cả bản chờ duyệt").onclick();assert.deepEqual(h.calls.map(x=>x.action),["list","refresh_batch","list"]);assert.equal(h.calls[1].confirm,true);assert.equal(h.calls[1].items.length,1);assert.equal(h.list.children.length,1);});

for(const [name,bad] of Object.entries({invalid_late:[...rows,{...rows[0],id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",sourceId:"auto-product",url:"https://untrusted.invalid/"}],duplicate_id:[...rows,{...rows[0],sourceId:"auto-product"}],duplicate_topic:[...rows,{...rows[0],id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}]}))test("reject whole malformed list: "+name,async()=>{let initial=true;const h=harness(()=>{if(initial){initial=false;return ok({rows})}return ok({rows:bad})});await h.load.onclick();assert.equal(h.list.children.length,1);await h.load.onclick();assert.equal(h.list.children.length,0);assert.equal(h.controls.hidden,true);await h.controls.children.find(x=>x.textContent==="Phê duyệt các bản đã chọn").onclick();assert.ok(h.calls.every(x=>x.action==="list"));});
test("network failure invalidates previous list",async()=>{let initial=true;const h=harness(()=>{if(initial){initial=false;return ok({rows})}throw Error("fixture network failure")});await h.load.onclick();assert.equal(h.list.children.length,1);await h.load.onclick();assert.equal(h.list.children.length,0);assert.equal(h.controls.hidden,true);assert.equal(h.calls.length,2);});
