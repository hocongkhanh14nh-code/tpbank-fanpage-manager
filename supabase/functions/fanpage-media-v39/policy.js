export const MAX_FILE=8*1024*1024;
export const MAX_BATCH=12;
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const HASH=/^[a-f0-9]{64}$/;
export const ORIGINALS="fanpage-originals-v39";
export function normalizedAssets(value){
 for(let i=0;i<2&&typeof value==="string";i++){try{value=JSON.parse(value)}catch{return []}}
 return Array.isArray(value)?value:[];
}
export function metadataObject(value){for(let i=0;i<2&&typeof value==="string";i++){try{value=JSON.parse(value)}catch{return {}}}return value&&typeof value==="object"&&!Array.isArray(value)?value:{};}
export function requiresImage(item){const m=metadataObject(item?.metadata);return m.media_v39_required===true||m.image_required===true||m.requires_image===true||typeof m.image_brief==="string"&&m.image_brief.trim().length>0;}
export function formatOf(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>MAX_FILE)return null;
 const text=(a,b)=>String.fromCharCode(...bytes.subarray(a,b));
 if(bytes[0]===137&&text(1,4)==="PNG"&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10&&text(12,16)==="IHDR"&&bytes.length>=33){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),width=v.getUint32(16),height=v.getUint32(20);
  if(!width||!height||width>20000||height>20000||width*height>60000000)return null;
  return {mime:"image/png",ext:"png"};
 }
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217)return {mime:"image/jpeg",ext:"jpg"};
 if(text(0,4)==="RIFF"&&text(8,12)==="WEBP"&&["VP8 ","VP8L","VP8X"].includes(text(12,16))&&bytes.length>=20){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(v.getUint32(4,true)+8!==bytes.length)return null;
  return {mime:"image/webp",ext:"webp"};
 }
 return null;
}
export function validAsset(itemId,asset){
 if(!asset||asset.type!=="image"||typeof asset.path!=="string")return false;
 if(asset.bucket===ORIGINALS)return HASH.test(asset.sha256||"")&&new RegExp("^"+asset.sha256+"\\.(png|jpg|webp)$").test(asset.path);
 return asset.bucket==="fanpage-draft-media"&&UUID.test(itemId)&&asset.path.startsWith(itemId+"/")&&/^[a-f0-9]{64}\.webp$/.test(asset.path.slice(itemId.length+1));
}
export function attachAsset(assets,asset){
 const current=normalizedAssets(assets);
 if(current.some(x=>x?.sha256===asset.sha256||x?.bucket===asset.bucket&&x?.path===asset.path))return {assets:current,duplicate:true};
 return {assets:[...current,asset],duplicate:false};
}
export function destinationFor(fileName,selectedId,knownIds){
 const match=String(fileName||"").match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})__/i);
 const id=match?match[1].toLowerCase():selectedId;
 return typeof id==="string"&&knownIds.includes(id)?id:null;
}
export function retryable(error){return !error?.status||error.status===408||error.status===429||error.status>=500;}

// Image references persist in media_assets and metadata; never fetch or delete the remote file.
const IMAGE_LINK_KEYS=["image_url","imageUrl","media_url","cover_url","thumbnail_url"];
export function imageLink(value,origin){
 if(value?.bucket)return null;
 const raw=typeof value==="string"?value:(value?.url||value?.src);
 if(typeof raw!=="string"||raw.length>4096)return null;
 try{
  const u=new URL(raw);
  if(u.protocol!=="https:"||u.username||u.password||u.port||!(u.origin===new URL(origin).origin||["canva.link","canva.com","www.canva.com","tpb.vn"].includes(u.hostname)))return null;
  return u.href;
 }catch{return null}
}
export function externalImageEntries(item,origin){
 const m=metadataObject(item?.metadata), assets=normalizedAssets(item?.media_assets);
 const values=[...assets,...IMAGE_LINK_KEYS.map(k=>m[k]),...(Array.isArray(m.images)?m.images:[]),...(Array.isArray(m.media)?m.media:[])];
 const entries=new Map();
 for(const v of values){
  const url=imageLink(v,origin);
  if(url)entries.set(url,{url,isLink:v?.type==="canva_design",label:typeof v?.label==="string"?v.label:""});
 }
 return [...entries.values()];
}
export function detachExternalImage(item,selectedUrl,origin){
 const url=imageLink(selectedUrl,origin);
 if(!url||!externalImageEntries(item,origin).some(x=>x.url===url))return null;
 const meta={...metadataObject(item.metadata)};
 const keep=v=>imageLink(v,origin)!==url;
 for(const k of IMAGE_LINK_KEYS)if(!keep(meta[k]))delete meta[k];
 for(const k of ["images","media"])if(Array.isArray(meta[k]))meta[k]=meta[k].filter(keep);
 return {url,meta,assets:normalizedAssets(item.media_assets).filter(keep)};
}
export function visibleImageLinks(item,origin){
 const entries=externalImageEntries(item,origin),m=metadataObject(item?.metadata);
 if(!["published","archived"].includes(item.status)||!Array.isArray(m.hidden_internal_images))return entries;
 return entries.filter(a=>!m.hidden_internal_images.some(h=>h?.url===a.url));
}
