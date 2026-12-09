// Review-only input contract: no arbitrary URLs, customer content, or automatic approval.
export const ORIGIN="https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app";
export const PROJECT="https://dxoxpgudpuespexthacv.supabase.co";
const exact=(o,ks)=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export const topics=Object.freeze(["account-product","account-shopname","auto-product","business-product","card-product","deposit-product","home-product","qr-product","softpos-product"]);
export function validReviewRequest(b,now=Date.now()){
 if(exact(b,["action"])&&b.action==="list")return true;
 if(exact(b,["action","id","hash","source","confirm"])&&b.action==="refresh")return uuid(b.id)&&hash(b.hash)&&topics.includes(b.source)&&b.confirm===true;
 if(exact(b,["action","items","confirm"])&&b.action==="refresh_batch")return b.confirm===true&&Array.isArray(b.items)&&b.items.length>=1&&b.items.length<=9&&new Set(b.items.map(x=>x?.id)).size===b.items.length&&b.items.every(x=>exact(x,["id","hash"])&&uuid(x.id)&&hash(x.hash));
 if(!exact(b,["action","items","validUntil","confirm"])||b.action!=="approve"||b.confirm!==true||!Array.isArray(b.items)||b.items.length<1||b.items.length>9||typeof b.validUntil!=="string"||!Number.isFinite(now))return false;
 const until=Date.parse(b.validUntil);
 return Number.isFinite(until)&&until>now&&until<=now+30*86400000&&new Set(b.items.map(x=>x?.id)).size===b.items.length&&b.items.every(x=>exact(x,["id","hash"])&&uuid(x.id)&&hash(x.hash));
}
export const ownerAllowed=(member,control)=>member?.role==="owner"&&member.is_active===true&&control?.live_enabled===false&&control.simulation_master===true;
export function exactCandidate(row,item,source){
 return !!row&&!!source&&row.id===item.id&&row.source_hash===item.hash&&row.status==="pending"&&row.visibility==="public"&&row.category==="product"&&row.source_url===source.url&&row.question===source.question&&row.answer===source.answer;
}
