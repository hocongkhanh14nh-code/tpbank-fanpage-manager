import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const client=readFileSync(new URL("../media-v39-policy.js",import.meta.url),"utf8");
assert.equal(client,readFileSync(new URL("../supabase/functions/fanpage-media-v39/policy.js",import.meta.url),"utf8"));
const {formatOf,requiresImage,validAsset,attachAsset,destinationFor,retryable,normalizedAssets,ORIGINALS,MAX_FILE,imageLink,externalImageEntries,detachExternalImage,visibleImageLinks}=await import("data:text/javascript;base64,"+Buffer.from(client).toString("base64"));
const id="11111111-2222-4333-8444-555555555555",other="99999999-2222-4333-8444-555555555555",hash="a".repeat(64);
const png=Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l5sAAAAASUVORK5CYII=","base64"));
assert.equal(formatOf(png).ext,"png");
assert.equal(formatOf(new Uint8Array(20)),null);
assert.equal(formatOf(new Uint8Array(MAX_FILE+1)),null);
assert.equal(requiresImage({metadata:JSON.stringify({image_brief:"Needs photo"})}),true);
assert.equal(requiresImage({metadata:{media_v39_required:false}}),false);
assert.equal(requiresImage({metadata:{media_v39_required:true}}),true);
const a={type:"image",bucket:ORIGINALS,path:hash+".png",sha256:hash};
assert.equal(validAsset(id,a),true);
assert.equal(validAsset(id,{...a,path:hash+"xpng"}),false);
assert.equal(validAsset(id,{...a,path:"../"+a.path}),false);
assert.equal(validAsset(id,{type:"image",bucket:"fanpage-draft-media",path:id+"/"+hash+".webp"}),true);
assert.equal(validAsset(other,{type:"image",bucket:"fanpage-draft-media",path:id+"/"+hash+".webp"}),false);
assert.equal(attachAsset([],a).assets.length,1);
assert.equal(attachAsset(JSON.stringify([a]),a).duplicate,true);
assert.equal(attachAsset([a],a).assets.length,1);
assert.equal(destinationFor(id+"__x.png","",[id]),id);
assert.equal(destinationFor(other+"__x.png",id,[id]),null);
assert.equal(destinationFor("x.png",id,[id]),id);
assert.equal(destinationFor("x.png","",[id]),null);
assert.equal(retryable({status:503}),true);
assert.equal(retryable({status:429}),true);
assert.equal(retryable({status:403}),false);
assert.equal(normalizedAssets(JSON.stringify(JSON.stringify([a]))).length,1);
console.log("PASS: 23 original media policy assertions");
 
// Exercise the actual thumbnail and removal UI functions with isolated DOM/API fixtures.
const source=readFileSync(new URL("../app.js",import.meta.url),"utf8");
const backend=readFileSync(new URL("../supabase/functions/fanpage-media-v39/index.ts",import.meta.url),"utf8");
const vm=await import("node:vm");
const fixture={id,status:"draft",updated_at:"2026-12-16T00:00:00Z",title:"Fixture",body:"Unchanged",media_assets:[a]};
let permitted=true,confirmed=true,editing=false,replyMode="ok",signed="https://storage.example.test/object",calls=[],merged=null,epoch=0;
const el=(tag,props={},...children)=>{
 const n={tag,props,children,isConnected:true,disabled:false,textContent:props.text||"",replaceChildren(...c){this.children=c},addEventListener(name,fn){this[name]=fn}};
 if(tag==="img")Object.defineProperty(n,"src",{set(v){this.url=v;queueMicrotask(()=>v.includes("broken")?this.onerror?.():this.onload?.())}});
 return n;
};
const ctx=vm.createContext({el,URL,setTimeout,clearTimeout,queueMicrotask,CONFIG:{supabaseUrl:"https://storage.example.test"},sessionEpoch:0,
 mediaAssets:i=>i.media_assets||[],parseMeta:v=>v||{},validAsset,visibleImageLinks,imageLink,LEGACY_MEDIA_MANIFEST:[],MEDIA_FN_URL:"legacy",
 mediaCall:async(action,payload)=>{calls.push({action,payload});if(action==="sign")return {url:signed};if(replyMode==="error")throw Error("STALE");return {removed:true,item:{...fixture,media_assets:[]}};},
 api:async()=>{throw Error("legacy not configured")},window:{IntersectionObserver:null,confirm:()=>confirmed},canSubmit:()=>permitted,role:()=>"owner",
 document:{querySelector:()=>editing?{closest:()=>({hidden:false})}:null},mergeItem:i=>merged=i,toast:()=>{},state:{selectedId:id,view:"content"},sharedReview:()=>true,renderList:()=>{},renderDetail:()=>{},refresh:async()=>{}});
function section(begin,end){const i=source.indexOf(begin),j=source.indexOf(end,i);assert.ok(i>=0&&j>i);return source.slice(i,j)}
vm.runInContext(section("function editorialThumb(item){","\nfunction fact(label, value)")+"\n"+section("function presentationAssets(item){","\nfunction renderImagePreview(item, meta"),ctx);
const delay=()=>new Promise(resolve=>setTimeout(resolve,10));
let thumb=ctx.editorialThumb(fixture);await delay();assert.equal(thumb.children[0].tag,"img");assert.equal(calls[0].payload.path,a.path);
signed="https://untrusted.example.test/image";thumb=ctx.editorialThumb(fixture);await delay();assert.equal(thumb.children[0].children[1].props.text,"Không tải được ảnh");
thumb=ctx.editorialThumb({...fixture,media_assets:[]});assert.equal(thumb.children[0].children[1].props.text,"Chưa có ảnh");
permitted=false;assert.equal(ctx.draftImageRemoval(fixture,a),null);permitted=true;
const locked=ctx.draftImageRemoval({...fixture,status:"approved"},a);calls=[];await locked.children[0].click();assert.equal(calls.length,0);assert.match(locked.children[1].textContent,/hủy lịch/);
for(const status of ["idea","draft","rejected","pending_approval","approved","scheduled","published","archived"])assert.ok(ctx.draftImageRemoval({...fixture,status},a),status);
assert.equal(ctx.presentationAssets({...fixture,status:"published",metadata:{hidden_internal_images:[{bucket:a.bucket,path:a.path}]}}).length,0);
assert.equal(ctx.presentationAssets({...fixture,status:"draft",metadata:{hidden_internal_images:[{bucket:a.bucket,path:a.path}]}}).length,1);
const controls=ctx.draftImageRemoval(fixture,a),btn=controls.children[0],msg=controls.children[1];
calls=[];confirmed=false;await btn.click();assert.equal(calls.length,0);
confirmed=true;editing=true;await btn.click();assert.equal(calls.length,0);editing=false;
replyMode="error";await btn.click();assert.equal(msg.textContent,"STALE");assert.equal(btn.disabled,false);
replyMode="ok";await btn.click();assert.equal(calls.at(-1).action,"remove_image");assert.equal(calls.at(-1).payload.expected_updated_at,fixture.updated_at);assert.equal(merged.body,"Unchanged");assert.equal(merged.media_assets.length,0);
const start=backend.indexOf('if(b.action==="remove_image")'),stop=backend.indexOf('if(b.action==="require_image")',start);
assert.ok(start>0&&stop>start);const removal=backend.slice(start,stop);
assert.match(removal,/\["idea","draft","rejected","pending_approval","published","archived"\]/);assert.match(removal,/if\(!fresh\.fresh\)throw Error\("STALE"\)/);
assert.match(removal,/validAsset\(item\.id,a\)/);assert.match(removal,/requires_compliance_check=true/);
assert.doesNotMatch(removal,/DELETE FROM|\.remove\(|SET body=|fetch\(/i);
assert.match(removal,/presentation_only:true/);assert.match(removal,/WHEN status=\x27pending_approval\x27 THEN \x27draft\x27/);assert.match(removal,/if\(activeJob\|\|handoff\)throw Error\("LOCKED"\)/);
assert.ok(backend.lastIndexOf('if(!EDITORS.includes(member.role))',start)>0);
console.log("PASS: poster thumbnail, all-state controls, historical display removal, stale/error/cancel and backend source guards");

const origin="https://storage.example.test",target="https://tpb.vn/qa/poster.png",otherUrl="https://tpb.vn/qa/other.png";
const linkItem={...fixture,media_assets:[a,{type:"image",url:target},{type:"image",url:otherUrl}],metadata:{image_url:target,cover_url:otherUrl,images:[target,otherUrl],media:[{src:target}],compliance:{overall:"PASS"},media_v39_required:true}};
assert.equal(externalImageEntries(linkItem,origin).length,2);
for(const bad of ["http://tpb.vn/qa","https://tpb.vn.evil.invalid/a","https://u:p@tpb.vn/a","https://tpb.vn:1234/a","javascript:alert(1)"])assert.equal(imageLink(bad,origin),null);
const detached=detachExternalImage(linkItem,target,origin);
assert.equal(detached.assets.length,2);assert.equal(detached.meta.image_url,undefined);
assert.equal(detached.meta.cover_url,otherUrl);assert.deepEqual(detached.meta.images,[otherUrl]);assert.equal(detached.meta.media.length,0);
assert.equal(detached.meta.compliance.overall,"PASS");assert.equal(detached.meta.media_v39_required,true);assert.equal(linkItem.metadata.image_url,target);
assert.equal(detachExternalImage(linkItem,"https://tpb.vn/not-attached.png",origin),null);
assert.equal(visibleImageLinks({...linkItem,status:"published",metadata:{...linkItem.metadata,hidden_internal_images:[{url:target}]}},origin).length,1);
assert.equal(visibleImageLinks({...linkItem,status:"draft",metadata:{...linkItem.metadata,hidden_internal_images:[{url:target}]}},origin).length,2);
assert.ok(ctx.draftImageRemoval(linkItem,{url:target}));
console.log("PASS: external image allowlist, exact attachment matching, detach all matching stored refs, preserve unrelated fields and history");
