const enc=new TextEncoder();
export async function hmacHex(secret,bytes){
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const signed=await crypto.subtle.sign("HMAC",key,typeof bytes==="string"?enc.encode(bytes):bytes);
 return Array.from(new Uint8Array(signed),x=>x.toString(16).padStart(2,"0")).join("");
}
export function safeEqual(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
export async function verifySignature(secret,raw,sig){if(!secret||!/^sha256=[0-9a-f]{64}$/.test(sig||""))return false;return safeEqual("sha256="+await hmacHex(secret,raw),sig);}
export async function verificationToken(secret){return secret?await hmacHex(secret,"TPBank-Fanpage-Webhook-Verify-v38"):null;}
export function incomingEvents(payload,pageId){
 if(payload?.object!=="page"||!Array.isArray(payload.entry))return [];
 const events=[];
 for(const e of payload.entry.slice(0,100)){
 if(String(e.id)!==pageId)continue;
 for(const x of (Array.isArray(e.messaging)?e.messaging:[]).slice(0,100)){
 if(x.message?.is_echo||String(x.sender?.id)===pageId||String(x.recipient?.id)!==pageId||!x.message?.mid||typeof x.message.text!=="string")continue;
 events.push({channel:"messenger",key:"m:"+x.message.mid,text:x.message.text});
 }
 for(const x of (Array.isArray(e.changes)?e.changes:[]).slice(0,100)){
 const v=x.value;
 if(x.field!=="feed"||v?.item!=="comment"||v.verb!=="add"||!v.comment_id||!v.from?.id||String(v.from.id)===pageId||typeof v.message!=="string")continue;
 events.push({channel:"comment",key:"c:"+v.comment_id,text:v.message});
 }
 }
 return events.slice(0,200);
}