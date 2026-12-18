// Provider policy only. NOT wired to any live endpoint.
// Exact approved snapshot, no inferred authorization from an old approval.
import {effectiveCompliance} from "./approval.js";
import {scheduleWindow} from "./internal-publish-policy.mjs";
export const PAGE="103251161490806";
export const POST_ID=/^\d+_\d+$/;
export function epoch(value){
 if(typeof value==="number"||typeof value==="string"&&/^\d+$/.test(value))return Number(value);
 const ms=Date.parse(value||"");return Number.isFinite(ms)?Math.floor(ms/1000):NaN;
}
export function normalize(value,kind){
 for(let i=0;i<2&&typeof value==="string";i++){try{value=JSON.parse(value)}catch{return kind==="array"?[]:{}}}
 return kind==="array"?(Array.isArray(value)?value:[]):(value&&typeof value==="object"&&!Array.isArray(value)?value:{});
}
export function publicationLinked(item){
 const meta=normalize(item?.metadata,"object");
 return Boolean(item?.published_at)||["facebook_post_id","external_post_id","meta_post_id","scheduled_post_id","metricool","publication_id","published_post_id"].some(k=>Object.hasOwn(meta,k));
}
export function originalImages(item){
 const assets=normalize(item?.media_assets,"array");
 if(!assets.length||!assets.every(a=>a?.type==="image"&&/^[a-f0-9]{64}$/.test(a.sha256||"")&&(
 (a.bucket==="fanpage-originals-v39"&&new RegExp("^"+a.sha256+"\\.(png|jpg|webp)$").test(a.path||""))||
 (a.bucket==="fanpage-draft-media"&&a.path===item?.id+"/"+a.sha256+".webp"))))return [];
 return assets;
}
export function preflight({route="meta",item,account,now,expectedVersion,confirm=false,approvalEvent,live=false,internal=false,phase="queue"}){
 const errors=[],valid=originalImages(item);
 if(!item||item.status!=="approved"||item.platform!=="facebook"||item.content_type!=="post"||!item.approved_at||!item.approved_by||approvalEvent?.action!=="approved")errors.push("NOT_APPROVED");
 if(publicationLinked(item))errors.push("ALREADY_LINKED");
 if(!expectedVersion||!Number.isFinite(Date.parse(expectedVersion))||Date.parse(expectedVersion)!==Date.parse(item?.updated_at))errors.push("STALE");
 const at=epoch(item?.scheduled_at),delta=at-Math.floor(now/1000);
 // Extra 2-minute buffer over Meta's documented 10-minute minimum.
 if(internal?!scheduleWindow(at,now,phase):(!Number.isFinite(delta)||delta<720||delta>75*86400))errors.push("SCHEDULE_WINDOW");
 if(route!=="buffer"&&(account?.external_page_id!==PAGE||account?.connection_status!=="connected"||!["pages_manage_posts","pages_read_engagement"].every(x=>account.granted_scopes?.includes(x))||!account.page_tasks?.some(x=>["CREATE_CONTENT","MANAGE"].includes(x))))errors.push("META_PERMISSION");
 if(typeof item?.body!=="string"||!item.body.trim()||item.body.length>8000)errors.push("INVALID_MESSAGE");
 // Require exact approved image files; never turn an image post into a text-only post.
 if(!valid.length||valid.length>10)errors.push("INVALID_IMAGES");
 const compliance=effectiveCompliance(item?.metadata);
 // Fail closed even for legacy queued snapshots; only reviewed WARNING can be acknowledged.
 if(compliance==="FAIL"||compliance==="NONE")errors.push("COMPLIANCE_BLOCKED");
 if(compliance==="WARNING"&&!confirm)errors.push("REVIEW_EXCEPTION_NOT_CONFIRMED");
 if(!confirm)errors.push("CONFIRM_REQUIRED");
 if(!live)errors.push("LIVE_DISABLED");
 return {ok:errors.length===0,errors,at,assets:valid};
}
export function compareScheduled({items,complete,message,at}){
 if(!complete||!Array.isArray(items)||typeof message!=="string"||!message.trim()||!Number.isSafeInteger(at))return {state:"unverified"};
 if(items.some(x=>!x||(typeof x.message!=="string"&&epoch(x.scheduled_publish_time)===at)))return {state:"unverified"};
 const candidates=items.filter(x=>x.message===message);
 return candidates.length?{state:"collision",count:candidates.length}:{state:"clear"};
}
export function graphFeedBody({message,at,photoIds,now}){
 if(typeof message!=="string"||!message.trim()||!Number.isSafeInteger(at)||at-Math.floor(now/1000)<600||at-Math.floor(now/1000)>75*86400||!Array.isArray(photoIds)||!photoIds.length||photoIds.length>10||!photoIds.every(x=>/^\d+$/.test(x))||new Set(photoIds).size!==photoIds.length)throw Error("INVALID_SCHEDULE");
 return new URLSearchParams({message,published:"false",scheduled_publish_time:String(at),unpublished_content_type:"SCHEDULED",attached_media:JSON.stringify(photoIds.map(media_fbid=>({media_fbid})))});
}
export function verifyMetaPost({data,id,message,at}){
 return typeof id==="string"&&POST_ID.test(id)&&id.startsWith(PAGE+"_")&&data?.id===id&&data?.message===message&&data?.is_published===false&&epoch(data?.scheduled_publish_time)===at;
}
