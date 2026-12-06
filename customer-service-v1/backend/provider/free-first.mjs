// Shared Preview-only Groq Free-first policy. A human account attestation is not an API billing guarantee.
export const FREE_WINDOW_MS=12*60*60*1000;
export const SHADOW_RESERVE_VND=1000;
// Conservative shadow reservation: full 131072 context at $0.075/M input + 512 output at $0.30/M,
// using planning FX 35000 VND/USD and 2x contingency, rounded up. Not a current exchange-rate quote.
// https://console.groq.com/docs/models ; reviewed 2026-12-06. Actual bills require reconciliation.
const isDigest=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
export async function fingerprint(key){if(typeof key!=="string"||!key.trim())return "";return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key))),x=>x.toString(16).padStart(2,"0")).join("");}
export function makeFreeConfig(keyFingerprint,now=Date.now()){
 if(!isDigest(keyFingerprint)||!Number.isFinite(now))throw Error("INVALID");
 return {mode:"free_only",freeTierAttested:true,retentionAttested:true,dedicatedKeyAttested:true,noUpgrade:true,keyFingerprint,verifiedAt:new Date(now).toISOString(),verifiedUntil:new Date(now+FREE_WINDOW_MS).toISOString(),pricingSource:"https://console.groq.com/docs/models",shadowReserveVnd:SHADOW_RESERVE_VND,method:"owner_attestation",hardCapVerified:false};
}
export function freeState(config,keyFingerprint,now=Date.now()){
 const verified=Date.parse(config?.verifiedAt),until=Date.parse(config?.verifiedUntil);
 if(!config||config.mode!=="free_only"||config.method!=="owner_attestation"||config.freeTierAttested!==true||config.retentionAttested!==true||config.dedicatedKeyAttested!==true||config.noUpgrade!==true||config.shadowReserveVnd!==SHADOW_RESERVE_VND||config.pricingSource!=="https://console.groq.com/docs/models")return {ok:false,reason:"free_attestation_required"};
 if(!isDigest(keyFingerprint)||!isDigest(config.keyFingerprint)||keyFingerprint!==config.keyFingerprint)return {ok:false,reason:"key_changed"};
 if(!Number.isFinite(now)||!Number.isFinite(verified)||!Number.isFinite(until)||verified>now||until-verified!==FREE_WINDOW_MS||until<=now)return {ok:false,reason:"free_attestation_expired"};
 if(config.blockedUntil!==undefined){const end=Date.parse(config.blockedUntil);if(!Number.isFinite(end))return {ok:false,reason:"free_attestation_required"};if(end>now)return {ok:false,reason:"provider_cooldown",retryAt:new Date(end).toISOString()};}
 return {ok:true,ceiling:SHADOW_RESERVE_VND,expiresAt:new Date(until).toISOString()};
}
export function pauseUntil(status,retryAfter,now=Date.now()){
 if(status===429){let seconds=Number(retryAfter);if(retryAfter==null||retryAfter===""||!Number.isFinite(seconds)||seconds<0){const parsed=Date.parse(retryAfter);seconds=Number.isFinite(parsed)?Math.ceil((parsed-now)/1000):60;}
 return new Date(now+Math.max(60,Math.min(86400,seconds))*1000).toISOString();}
 // Configuration/billing/provider failures require manual review, never paid fallback.
 if([400,401,402,403,404].includes(status))return new Date(now+FREE_WINDOW_MS).toISOString();
 return null;
}
