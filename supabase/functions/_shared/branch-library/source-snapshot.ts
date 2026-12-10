import {parse} from "npm:parse5@7.3.0";
import {sources,sourceMatches} from "./source-catalog.mjs";
import {sourceFingerprint} from "./source-fingerprint-v4.mjs";
import {projectReferenceTree} from "./policy.mjs";

async function digest(bytes:Uint8Array<ArrayBuffer>){
 return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
}
class KnowledgeError extends Error {
 constructor(public code:string){super(code);}
}
export function sourceFailureReason(error:unknown){
 if(error instanceof KnowledgeError)return error.code.toLowerCase();
 if(error instanceof Error&&["SOURCE_REFERENCE_LIMIT","SOURCE_TREE_LIMIT","SOURCE_REFERENCE_EMPTY"].includes(error.message))return error.message.toLowerCase();
 return "source_unavailable";
}
function safeOfficialUrl(value:string,base?:string){
 let u:URL;try{u=new URL(value,base);}catch{throw new KnowledgeError("SOURCE_REDIRECT_INVALID");}
 if(u.protocol!=="https:"||!["tpb.vn","www.tpb.vn"].includes(u.hostname)||u.username||u.password||u.port)throw new KnowledgeError("SOURCE_REDIRECT_BLOCKED");
 return u.href;
}
export async function snapshot(source:string){
 if(!sources.some(s=>s.url===source))throw new KnowledgeError("SOURCE_NOT_ALLOWED");
 let current=safeOfficialUrl(source),r:Response|undefined;
 const signal=AbortSignal.timeout(12000);
 try{
  for(let hop=0;hop<=4;hop++){
   r=await fetch(current,{redirect:"manual",signal,headers:{Accept:"text/html","Accept-Language":"vi-VN,vi;q=0.9"}});
   if(![301,302,303,307,308].includes(r.status))break;
   const target=r.headers.get("location");await r.body?.cancel().catch(()=>{});
   if(!target||hop===4)throw new KnowledgeError("SOURCE_REDIRECT_LIMIT");
   current=safeOfficialUrl(target,current);
  }
 }catch(e){if(e instanceof KnowledgeError)throw e;throw new KnowledgeError(signal.aborted?"SOURCE_TIMEOUT":"SOURCE_NETWORK");}
 if(r?.status!==200)throw new KnowledgeError("SOURCE_HTTP_"+(r?.status??0));
 if(!r.body||!(r.headers.get("content-type")||"").toLowerCase().includes("text/html"))throw new KnowledgeError("SOURCE_CONTENT_TYPE");
 const reader=r.body.getReader();let n=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2_000_000)throw new KnowledgeError("SOURCE_TOO_LARGE");chunks.push(value);}}catch(e){if(e instanceof KnowledgeError)throw e;throw new KnowledgeError(signal.aborted?"SOURCE_TIMEOUT":"SOURCE_READ_FAILED");}finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(n);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length;}
 if(n===0)throw new KnowledgeError("SOURCE_EMPTY");
 // Validate expected product evidence; do not hash a generic home, CAPTCHA, or error page.
 let proof;try{proof=await sourceFingerprint(bytes);}catch{throw new KnowledgeError("SOURCE_INVALID_UTF8");}
 if(!sourceMatches(source,proof.text.normalize("NFC")))throw new KnowledgeError("SOURCE_PRODUCT_NOT_FOUND");
 const content=projectReferenceTree(parse(proof.text));
 if(new TextEncoder().encode(content).length>200000||!sourceMatches(source,content))throw new KnowledgeError("SOURCE_REFERENCE_UNVERIFIED");
 // Raw digest retained separately. Projection is only reference text; no product policy or dispatch permission.
 return {content,contentHash:await digest(new TextEncoder().encode(content)),rawHash:proof.rawHash,finalUrl:current,checkedAt:new Date().toISOString()};
}
