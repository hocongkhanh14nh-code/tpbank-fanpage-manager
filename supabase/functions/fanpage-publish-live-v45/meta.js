// Source-only candidate. Requires a separately authorized test Page to enable writes in QA.
// Never pass a production Page token to a Preview instance.
import {compareScheduled} from "./policy.js";
import {directFeedBody,scheduleWindow} from "./internal-publish-policy.mjs";
const PRODUCTION_PAGE="103251161490806";
const validId=(id,page)=>typeof id==="string"&&new RegExp("^"+page+"_\\d+$").test(id);
const epoch=v=>typeof v==="number"||/^\d+$/.test(String(v))?Number(v):Math.floor(Date.parse(v)/1000);
function photoTargets(attachment){
 if(!attachment?.data||attachment.paging?.next)return null;
 const ids=[];
 for(const a of attachment.data){
  const sub=a.subattachments;
  if(sub?.paging?.next)return null;
  if(sub?.data?.length){for(const b of sub.data){if(!b?.target?.id)return null;ids.push(String(b.target.id));}}
  else {if(!a?.target?.id)return null;ids.push(String(a.target.id));}
 }
 return ids;
}
function samePhotos(a,b){return Array.isArray(a)&&Array.isArray(b)&&a.length>0&&a.length===b.length&&new Set(a).size===a.length&&a.every(x=>b.includes(x))}
export function createProvider({page,token,version="v26.0",environment="preview",writeEnabled=false,fetcher=fetch,clock=()=>Date.now()}){
 if(!/^\d+$/.test(page)||typeof token!=="string"||!token||!/^v\d+\.\d+$/.test(version))throw Error("META_CONFIG");
 const canWrite=writeEnabled===true&&((environment==="preview"&&page!==PRODUCTION_PAGE)||(environment==="production"&&page===PRODUCTION_PAGE));
 const base="https://graph.facebook.com/"+version+"/";
 const readFields="id,message,is_published,scheduled_publish_time,created_time,permalink_url,attachments{target,subattachments{target}}";
 async function graph(path,method="GET",params={},body){
  if(![page+"/scheduled_posts",page+"/published_posts",page+"/photos",page+"/feed",page].includes(path)&&!validId(path,page))throw Error("META_PATH");
  if(method!=="GET"&&!canWrite)throw Error("LIVE_DISABLED");
  const u=new URL(base+path);for(const [k,v] of Object.entries(params))u.searchParams.set(k,String(v));
  const response=await fetcher(u,{method,body,headers:{Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(12000)});
  const data=await response.json();
  if(!response.ok||data?.error)throw Error(method==="GET"?"META_READ_FAILED":"META_WRITE_UNVERIFIED");
  return data;
 }
 async function listScheduled(edge="scheduled_posts",since=null){
  const rows=[];let after="";
  for(let i=0;i<5;i++){
   const data=await graph(page+"/"+edge,"GET",{fields:"id,message,scheduled_publish_time,is_published",limit:50,...(since?{since}:{}),...(after?{after}:{})});
   if(!Array.isArray(data?.data))return {rows,complete:false};
   rows.push(...data.data);if(!data.paging?.next)return {rows,complete:true};
   const n=data.paging?.cursors?.after;if(typeof n!=="string"||!n||n===after)return {rows,complete:false};after=n;
  }
  return {rows,complete:false};
 }
 async function preflight(context){
  const target=await graph(page,"GET",{fields:"id"});if(target.id!==page)return {state:"unverified"};
  const r=await listScheduled();if(!r.complete)return {state:"unverified"};
  const recent=await listScheduled("published_posts",Math.floor(clock()/1000)-86400*7);if(!recent.complete)return {state:"unverified"};
  const scheduled=compareScheduled({items:r.rows,complete:r.complete,message:context.message,at:context.at});
  if(scheduled.state!=="clear")return {state:scheduled.state};
  if(recent.rows.some(x=>!x))return {state:"unverified"};
  return {state:recent.rows.some(x=>x.message===context.message)?"collision":"clear"};
 }
 async function lookup(job){
  if(!validId(job.remote_id,page))return {state:"unverified"};
  const d=await graph(job.remote_id,"GET",{fields:readFields});
  if(d.id!==job.remote_id||d.message!==job.message||!samePhotos(photoTargets(d.attachments),job.photo_ids))return {state:"unverified"};
  if(d.is_published===false&&epoch(d.scheduled_publish_time)===job.at)return {state:"scheduled",id:d.id};
  const when=epoch(d.created_time);
  if(d.is_published===true&&Number.isFinite(when)&&Math.floor(clock()/1000)>=job.at-60&&typeof d.permalink_url==="string"&&/^https:\/\/(?:www\.|m\.)?facebook\.com\//.test(d.permalink_url))return {state:"published",id:d.id,published_at:new Date(clock()).toISOString(),meta_created_at:new Date(when*1000).toISOString(),permalink:d.permalink_url};
  return {state:"unverified"};
 }
 async function schedule(context,onStage){
  const direct=context.internal===true;
  if(!canWrite||typeof onStage!=="function")throw Error("LIVE_DISABLED");
  const {message,at,photos}=context;
  if(typeof message!=="string"||!message.trim()||!Number.isSafeInteger(at)||(direct?!scheduleWindow(at,clock(),"dispatch"):(at-Math.floor(clock()/1000)<720||at-Math.floor(clock()/1000)>75*86400))||!Array.isArray(photos)||photos.length<1||photos.length>4)throw Error("INVALID_SCHEDULE");
  for(const photo of photos)if(!(photo?.blob instanceof Blob)||photo.blob.size<16||photo.blob.size>8*1024*1024||!["image/png","image/jpeg","image/webp"].includes(photo.blob.type))throw Error("INVALID_IMAGE");
  const ids=[];let id=null;
  try{
   for(const p of photos){
    const form=new FormData();form.set("source",p.blob,"qa."+({"image/png":"png","image/jpeg":"jpg","image/webp":"webp"}[p.blob.type]));form.set("published","false");form.set("temporary","true");
    const r=await graph(page+"/photos","POST",{},form);
    if(typeof r.id!=="string"||!/^\d+$/.test(r.id))throw Error("META_WRITE_UNVERIFIED");
    ids.push(r.id);await onStage({state:"sending",photo_ids:[...ids]});
   }
   if(direct?!scheduleWindow(at,clock(),"dispatch"):at-Math.floor(clock()/1000)<600)throw Error("SCHEDULE_WINDOW");
   const form=direct?directFeedBody(message,ids):new URLSearchParams({message,published:"false",scheduled_publish_time:String(at),unpublished_content_type:"SCHEDULED",attached_media:JSON.stringify(ids.map(media_fbid=>({media_fbid})))});
   const r=await graph(page+"/feed","POST",{},form);
   if(!validId(r.id,page))throw Error("META_WRITE_UNVERIFIED");
   id=r.id;await onStage({state:"sending",remote_id:id,photo_ids:[...ids]});
   const check=await lookup({remote_id:id,message,at,photo_ids:ids});
   if(check.state!==(direct?"published":"scheduled"))throw Error("META_UNCERTAIN");
   return check;
  }catch{await onStage({state:"uncertain",remote_id:id,photo_ids:[...ids]});return {state:"uncertain",id}}
 }
 async function cancel(job){
  if(!canWrite||!validId(job.remote_id,page)||job.at-Math.floor(clock()/1000)<120)throw Error("CANCEL_UNSAFE");
  const check=await lookup(job);if(check.state!=="scheduled")return {state:"unverified",id:job.remote_id};
  const d=await graph(job.remote_id,"DELETE");
  if(d.success!==true)return {state:"uncertain",id:job.remote_id};
  const r=await listScheduled();if(!r.complete||r.rows.some(x=>x.id===job.remote_id))return {state:"uncertain",id:job.remote_id};
  return {state:"cancelled",id:job.remote_id};
 }
 async function recover(job){if(!job.photo_ids?.length)return {state:"unverified"};const r=job.internal?await listScheduled("published_posts",job.at-60):await listScheduled();if(!r.complete)return {state:"unverified"};const matches=r.rows.filter(x=>x.message===job.message&&(job.internal||epoch(x.scheduled_publish_time)===job.at)&&validId(x.id,page));if(matches.length!==1)return {state:"unverified"};return lookup({...job,remote_id:matches[0].id});}
 return {preflight,lookup,schedule,cancel,recover};
}
