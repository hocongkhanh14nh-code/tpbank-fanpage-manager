// Versioned conservative HTML transport fingerprint. Never drop business content.
export const FINGERPRINT_SCHEME="utf8-html-transport-v4";
export function canonicalSourceText(text){
 if(typeof text!=="string"||!text.length||text.includes("\u0000"))throw Error("SOURCE_INVALID_TEXT");
 const normalized=text.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
 if(!normalized.length)throw Error("SOURCE_INVALID_TEXT");
 return normalized;
}
async function digest(bytes){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");}
export async function sourceFingerprint(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>2000000)throw Error("SOURCE_INVALID_BYTES");
 const text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);
 const canonical=canonicalSourceText(text);
 return {scheme:FINGERPRINT_SCHEME,hash:await digest(new TextEncoder().encode(canonical)),rawHash:await digest(bytes),text};
}
export function matchingEvidence(scope,hash,snapshot){
 return scope?.source_fingerprint_scheme===FINGERPRINT_SCHEME&&typeof scope.source_final_url==="string"&&scope.source_final_url===snapshot?.finalUrl&&hash===snapshot?.hash&&snapshot?.scheme===FINGERPRINT_SCHEME;
}
