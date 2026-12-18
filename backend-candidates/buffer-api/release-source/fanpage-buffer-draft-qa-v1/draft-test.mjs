import {probe} from './probe.mjs';
export const ORG='6b239ebb449a83f4e329d660',CHANNEL='6b239f43b77058c040f77d3b',PAGE='103251161490806';
const id=x=>typeof x==='string'&&/^[a-f0-9]{24}$/i.test(x);
const ensure=(ok,code)=>{if(!ok)throw Error(code)};
const u32=n=>new Uint8Array([n>>>24,n>>>16&255,n>>>8&255,n&255]);
function concat(...parts){const a=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let i=0;for(const p of parts){a.set(p,i);i+=p.length}return a}
function crc(bytes){let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0)}return (n^0xffffffff)>>>0}
function chunk(type,data){const v=concat(new TextEncoder().encode(type),data);return concat(u32(data.length),v,u32(crc(v)))}
export async function fixturePng(){const w=512,h=512,raw=new Uint8Array(h*(1+w*3));for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*(1+w*3)+1+x*3;const cross=Math.abs(x-y)<12||Math.abs(x+y-w+1)<12;const stripe=(Math.floor(x/64)+Math.floor(y/64))%2===0;raw.set(cross?[255,176,32]:stripe?[75,40,110]:[215,210,225],i)}const zip=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());return concat(new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',concat(u32(w),u32(h),new Uint8Array([8,2,0,0,0]))),chunk('IDAT',zip),chunk('IEND',new Uint8Array()))}
async function json(r){const b=await r.text();ensure(b.length<=262144,'RESPONSE_TOO_LARGE');return JSON.parse(b)}
async function gql(key,query,variables={},fetcher=fetch){const r=await fetcher('https://api.buffer.com',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({query,variables}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});ensure(r.ok,'GRAPHQL_HTTP_'+r.status);const j=await json(r);ensure(!j.errors?.length&&j.data,'GRAPHQL_REJECTED');return j.data}
export function draftInput(assetId,marker){ensure(id(assetId)&&/^[a-f0-9]{16}$/.test(marker),'INVALID_FIXTURE');return {channelId:CHANNEL,text:'[QA '+marker+'] KIỂM THỬ KỸ THUẬT — KHÔNG ĐĂNG FACEBOOK. Bản nháp giả lập, không phải nội dung truyền thông.',schedulingType:'automatic',mode:'addToQueue',saveToDraft:true,needsApproval:false,assets:[{image:{id:assetId}}]}}
export function verifyDraft(p,input){return id(p?.id)&&p.channelId===CHANNEL&&p.status==='draft'&&p.text===input.text&&p.externalLink==null&&Array.isArray(p.assets)&&p.assets.length===1&&p.assets[0].id===input.assets[0].image.id}
export async function testDraft(key,marker,fetcher=fetch){
 let stage='preflight',assetId=null,draftId=null;
 try{
 const p=await probe(key,fetcher);ensure(p.ok&&p.organizationId===ORG&&p.channelId===CHANNEL&&p.pageId===PAGE&&p.timezone==='Asia/Ho_Chi_Minh'&&p.channelSchedulingAllowed&&p.queueComplete,'DESTINATION_NOT_READY');
 stage='upload';const bytes=await fixturePng();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 const r=await fetcher('https://uploads.buffer.com/uploads',{method:'POST',headers:{Authorization:'Bearer '+key,'Tus-Resumable':'1.0.0','Content-Type':'application/offset+octet-stream','Upload-Length':String(bytes.length),'Upload-Metadata':'filename '+btoa('qa-do-not-publish-'+marker+'.png')+',organizationId '+btoa(ORG)},body:bytes,redirect:'error',signal:AbortSignal.timeout(20000)});
 ensure(r.status===201,'UPLOAD_HTTP_'+r.status);const a=await json(r);if(id(a.id))assetId=a.id;
 ensure(assetId&&a.status==='ready'&&a.type==='image'&&a.mimeType==='image/png'&&a.size===bytes.length&&a.image?.width===512&&a.image?.height===512,'ASSET_NOT_VERIFIED');
 stage='create_draft';const input=draftInput(assetId,marker);
 const d=await gql(key,'mutation CreateQADraft($input: CreatePostInput!) { createPost(input:$input) { __typename ... on PostActionSuccess { post { id channelId status text externalLink assets { id } } } ... on MutationError { message } } }',{input},fetcher);
 const post=d.createPost?.post;if(id(post?.id))draftId=post.id;
 ensure(d.createPost?.__typename==='PostActionSuccess'&&verifyDraft(post,input),'DRAFT_RECEIPT_UNVERIFIED');
 stage='readback';const b=await gql(key,'query { posts(first:50,input:{organizationId:"'+ORG+'",filter:{status:[draft],channelIds:["'+CHANNEL+'"]}}) { edges { node { id channelId status text externalLink assets { id } } } pageInfo { hasNextPage } } }',{},fetcher);
 ensure(Array.isArray(b.posts?.edges)&&b.posts.edges.filter(x=>x.node?.id===draftId&&verifyDraft(x.node,input)).length===1,'DRAFT_READBACK_UNVERIFIED');
 return {ok:true,stage:'complete',assetId,draftId,sha256:hash,bytes:bytes.length,posterVerified:true,draftVerified:true,scheduled:false,published:false,schedulerEnabled:false,marker};
 }catch(e){const code=e?.message;return {ok:false,stage,assetId,draftId,error:/^[A-Z][A-Z0-9_]{0,80}$/.test(code||'')?code:'QA_FAILED',retry:false,schedulerEnabled:false}}
}