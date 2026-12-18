// Server module only. No embedded credentials, cron, public handlers or automatic retries.
import {inspectRemote} from './reconcile.mjs';
import {DESTINATION as dest} from './schedule-contract.mjs';
import {selectChannel} from './release-source/fanpage-buffer-probe-v1/probe.mjs';
const check=(ok,code)=>{if(!ok) throw Error(code)};
const id=v=>typeof v==='string'&&/^[0-9a-f]{24}$/i.test(v);
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const types={png:'image/png',jpg:'image/jpeg',webp:'image/webp'};
export function approvedStorage(storage){
 return {async readApproved(img,job){
  const {bucket,path,sha256}=img;
  check(job.images.includes(img)&&img.type==='image'&&/^[a-f0-9]{64}$/.test(sha256),'INVALID_IMAGE');
  const ext=path.split('.').pop();
  check(Object.hasOwn(types,ext)&&((bucket==='fanpage-originals-v39'&&path===sha256+'.'+ext)||
   (bucket==='fanpage-draft-media'&&/^[0-9a-f-]{36}$/.test(job.contentId)&&path===job.contentId+'/'+sha256+'.webp')),'INVALID_PATH');
  const {data,error}=await storage.from(bucket).download(path);
  check(!error&&data?.size>=16&&data.size<=8388608,'IMAGE_SIZE');
  const bytes=new Uint8Array(await data.arrayBuffer());
  const tag=(offset,s)=>[...s].every((ch,i)=>bytes[offset+i]===ch.charCodeAt(0));
  check(bytes.length===data.size&&(ext==='png'?tag(0,'\x89PNG\r\n\x1a\n'):ext==='jpg'?tag(0,'\xff\xd8\xff')&&tag(bytes.length-2,'\xff\xd9'):tag(0,'RIFF')&&tag(8,'WEBP'))&&await hash(bytes)===sha256,'IMAGE_MISMATCH');
  return {bytes,size:bytes.length,mimeType:types[ext],sha256,ext};
 }};
}
const fields='id channelId status dueAt text assets { id }';
const calendar='query Calendar { posts(first:20,input:{organizationId:"'+dest.organizationId+'",filter:{status:[scheduled,sending],channelIds:["'+dest.channelId+'"]}}) { edges { node { '+fields+' } } pageInfo { hasNextPage } } }';
const create='mutation Schedule($input:CreatePostInput!) { createPost(input:$input){ __typename ... on PostActionSuccess { post { id } } ... on MutationError { message } } }';
export function bufferProvider({key,db,fetcher=fetch,clock=Date.now}){
 check(typeof key==='string'&&key.trim()&&typeof db?.reserveRequest==='function','CONFIG_MISSING');
 let approved=null,submitted=false;
 const receipts=[];
 async function send(operation,headers,body){
  check(await db.reserveRequest(operation)===true,'QUOTA');
  const upload=operation==='upload';
  const response=await fetcher(upload?'https://uploads.buffer.com/uploads':'https://api.buffer.com',{
   method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(upload?20000:10000),
   headers:{...headers,Authorization:'Bearer '+key},body});
  check(upload?response.status===201:response.ok,'BUFFER_HTTP_'+response.status);
  const raw=await response.text();check(raw.length<=524288,'OVERSIZE');
  return JSON.parse(raw);
 }
 async function graph(query,variables={},op='read'){
  const res=await send(op,{'Content-Type':'application/json'},JSON.stringify({query,variables}));
  check(!res.errors?.length&&res.data,'GRAPHQL_REJECTED');return res.data;
 }
 async function list(){
  const {posts}=await graph(calendar);
  check(posts?.pageInfo?.hasNextPage===false&&Array.isArray(posts.edges),'INCOMPLETE_CALENDAR');
  const rows=posts.edges.map(e=>e.node);
  check(rows.every(p=>id(p?.id)&&p.channelId===dest.channelId&&['scheduled','sending'].includes(p.status)&&Number.isFinite(Date.parse(p.dueAt))&&typeof p.text==='string'),'INVALID_CALENDAR');
  return rows;
 }
 async function preflight(job){
  check(!submitted&&job?.provider==='buffer'&&job.approved===true&&job.ownerActive===true&&job.snapshotCurrent===true&&
   (job.compliance==='PASS'||(job.compliance==='WARNING'&&job.warningAck===true))&&typeof job.message==='string'&&job.message.trim()&&
   Number.isSafeInteger(job.dueAt)&&job.dueAt>=clock()+900000&&job.dueAt<=clock()+75*86400000&&
   Array.isArray(job.images)&&job.images.length>=1&&job.images.length<=4,'INVALID_JOB');
  const data=await graph('query Destination { account { organizations { id } } channels(input:{organizationId:"'+dest.organizationId+'"}) { id organizationId service serviceId type timezone isDisconnected isLocked isQueuePaused allowedActions } }');
  const c=selectChannel(data.account?.organizations,data.channels);
  check(Object.keys(dest).every(k=>dest[k]===c[k])&&c.channelSchedulingAllowed&&c.channelReadingAllowed&&!c.queuePaused,'CHANNEL_UNAVAILABLE');
  const rows=await list();
  const collision=rows.some(p=>Date.parse(p.dueAt)===job.dueAt||p.text.trim()===job.message.trim());
  approved=collision||rows.length>=10?null:JSON.stringify(job);
  return {exactDestination:true,calendarComplete:true,collision,paused:false,limit:10,pending:rows.length,reservations:0};
 }
 return Object.freeze({kind:'buffer',preflight,inspect:job=>inspectRemote(job,graph,clock()),
  async upload(file){
   check(approved&&!submitted&&file.bytes instanceof Uint8Array&&file.bytes.length===file.size&&file.size>=16&&file.size<=8388608&&
    Object.hasOwn(types,file.ext)&&types[file.ext]===file.mimeType&&JSON.parse(approved).images[receipts.length]?.sha256===file.sha256&&await hash(file.bytes)===file.sha256,'BAD_UPLOAD');
   const asset=await send('upload',{'Tus-Resumable':'1.0.0','Content-Type':'application/offset+octet-stream','Upload-Length':String(file.size),
    'Upload-Metadata':'filename '+btoa('poster.'+file.ext)+',organizationId '+btoa(dest.organizationId)},file.bytes);
   check(id(asset?.id)&&asset.status==='ready'&&!receipts.includes(asset.id)&&
    (asset.type==null||asset.type==='image')&&(asset.size==null||asset.size===file.size)&&(asset.mimeType==null||asset.mimeType===file.mimeType),'ASSET_UNVERIFIED');
   receipts.push(asset.id);return {id:asset.id,status:'ready',sha256:file.sha256};
  },
  async schedule(job,ids){
   check(!submitted&&approved===JSON.stringify(job)&&receipts.length===job.images.length&&JSON.stringify(ids)===JSON.stringify(receipts),'INVALID_SCHEDULE');
   submitted=true;
   check(job.dueAt>=clock()+900000,'TOO_LATE');
   const input={channelId:dest.channelId,text:job.message,mode:'customScheduled',schedulingType:'automatic',dueAt:new Date(job.dueAt).toISOString(),assets:receipts.map(id=>({image:{id}}))};
   const {createPost:r}=await graph(create,{input},'create');
   check(r?.__typename==='PostActionSuccess'&&id(r.post?.id),'CREATE_UNCONFIRMED');
   return {id:r.post.id};
  },
  async readback(remote,job,ids){
   check(id(remote)&&ids.length===job.images.length&&ids.every(id),'INVALID_RECEIPT');
   const rows=(await list()).filter(p=>p.id===remote);
   const p=rows[0];
   return {exact:rows.length===1&&p.text===job.message&&Date.parse(p.dueAt)===job.dueAt&&Array.isArray(p.assets)&&JSON.stringify(p.assets.map(x=>x.id))===JSON.stringify(ids),status:p?.status};
  }
 });
}
