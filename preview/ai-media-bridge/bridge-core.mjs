// Preview-only core. No network credentials, live database adapter or publish API.
// The deployed OAuth adapter MUST validate issuer, audience, expiry, scope, membership.
export const MAX_BYTES = 8 * 1024 * 1024;
export const MAX_BATCH = 12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH = /^[0-9a-f]{64}$/;
const FORMATS = new Set(['image/png','image/jpeg','image/webp']);
export class BridgeError extends Error { constructor(code, status=400){ super(code); this.code=code; this.status=status; } }
const fail=(code,status)=>{throw new BridgeError(code,status)};
export const toolDescriptor={name:'attach_draft_images',title:'Attach images to draft (preview only)',description:'Copy authorized ChatGPT images to matching preview drafts. Never approve or publish.',inputSchema:{type:'object',additionalProperties:false,properties:{files:{type:'array',minItems:1,maxItems:12,items:{type:'object',additionalProperties:false,properties:{download_url:{type:'string'},file_id:{type:'string'},file_name:{type:'string'},mime_type:{type:'string'}},required:['download_url','file_id']}},targets:{type:'array',minItems:1,maxItems:12,items:{type:'object',additionalProperties:false,properties:{file_id:{type:'string'},draft_id:{type:'string'},expected_revision:{type:'string'},expected_sha256:{type:'string'}},required:['file_id','draft_id','expected_revision']}}},required:['files','targets']},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true,idempotentHint:true},_meta:{'openai/fileParams':['files'],securitySchemes:[{type:'oauth2',scopes:['fanpage:preview:media:write']}]},securitySchemes:[{type:'oauth2',scopes:['fanpage:preview:media:write']}]};
export function sourceUrl(raw,hosts){
 let u;try{u=new URL(raw)}catch{fail('SOURCE_URL')}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!hosts.has(u.hostname))fail('SOURCE_NOT_ALLOWED',403);
 return u;
}
export async function hash(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');}
export async function downloadBounded(raw,{hosts,fetcher=fetch,maxBytes=MAX_BYTES}){
 const u=sourceUrl(raw,hosts);let response;
 try{response=await fetcher(u,{redirect:'error',signal:AbortSignal.timeout(20000),cache:'no-store'});}catch{fail('NETWORK',503)}
 if(!response.ok)fail(response.status===401||response.status===403||response.status===410?'SOURCE_EXPIRED':'SOURCE_HTTP',response.status);
 const length=response.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxBytes))fail('SIZE',413);
 if(!response.body)fail('EMPTY');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();fail('SIZE',413)}chunks.push(value)}}catch(e){if(e instanceof BridgeError)throw e;fail('NETWORK',503)}finally{reader.releaseLock()}
 if(!size)fail('EMPTY');if(length!==null&&Number(length)!==size)fail('TRUNCATED',502);
 const out=new Uint8Array(size);let at=0;for(const c of chunks){out.set(c,at);at+=c.byteLength}return out;
}
export function mapping(files,targets){
 if(!Array.isArray(files)||!Array.isArray(targets)||!files.length||files.length>MAX_BATCH||files.length!==targets.length)fail('BATCH');
 const map=new Map();for(const t of targets){if(!t||!UUID.test(t.draft_id||'')||typeof t.file_id!=='string'||!t.file_id||typeof t.expected_revision!=='string'||!t.expected_revision||t.expected_sha256!==undefined&&!HASH.test(t.expected_sha256)||map.has(t.file_id))fail('TARGET');map.set(t.file_id,t)}
 const seen=new Set();return files.map(f=>{if(!f||typeof f.file_id!=='string'||!f.file_id||f.file_id.length>256||seen.has(f.file_id)||!map.has(f.file_id)||typeof f.download_url!=='string'||f.download_url.length>8192)fail('FILE_MAPPING');seen.add(f.file_id);const target=map.get(f.file_id);const prefix=typeof f.file_name==='string'&&f.file_name.match(/^([a-f0-9-]{36})__/i);if(prefix&&prefix[1].toLowerCase()!==target.draft_id.toLowerCase())fail('FILENAME_TARGET_MISMATCH');return {file:f,target}})
}
const retryable=e=>e instanceof BridgeError&&(e.status===408||e.status===429||e.status>=500)&&e.code!=='INTEGRITY';
export async function retry(work,{attempts=3,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){for(let i=0;i<attempts;i++){try{return await work()}catch(e){if(i===attempts-1||!retryable(e))throw e;await sleep(200*2**i)}}}
export async function ingestBatch(input,ctx,deps){
 // Fail closed: the real adapter is not included in this prototype.
 if(ctx?.environment!=='preview'||!ctx?.principal?.verified||!ctx.principal.scopes?.includes('fanpage:preview:media:write'))fail('UNAUTHORIZED',401);
 if(!['owner','admin','editor'].includes(ctx.principal.role)||!ctx.principal.active||!ctx.principal.workspace)fail('FORBIDDEN',403);
 const pairs=mapping(input.files,input.targets);const results=[];
 for(const {file,target} of pairs){let digest=null;
  try{
   // Adapter checks workspace membership, draft status, allowlisted preview ID and revision.
   await deps.checkDraft(ctx.principal,target);
   const bytes=await retry(()=>downloadBounded(file.download_url,deps),deps.retryOptions);
   digest=await hash(bytes);
   if(target.expected_sha256&&digest!==target.expected_sha256)fail('INTEGRITY',422);
   // Must perform actual bounded decode, not just check file extension or magic bytes.
   const fmt=await deps.decodeImage(bytes);if(!fmt||!FORMATS.has(fmt.mime)||!['png','jpg','webp'].includes(fmt.ext)||!Number.isInteger(fmt.width)||!Number.isInteger(fmt.height)||fmt.width<1||fmt.height<1||fmt.width*fmt.height>20000000||fmt.animated)fail('BAD_IMAGE',415);
   if(file.mime_type&&file.mime_type!==fmt.mime)fail('MIME_MISMATCH',415);
   const path=`${digest}.${fmt.ext}`;
   // The live adapter must implement this using a draft-row lock + storage SDK.
   // It must verify readback hash, recheck status/revision/membership, and never modify approval or schedule.
   const outcome=await retry(()=>deps.commitVerified({principal:ctx.principal,target,path,sha256:digest,bytes,mime:fmt.mime,label:typeof file.file_name==='string'?file.file_name.slice(0,160):`image.${fmt.ext}`}),deps.retryOptions);
   if(outcome?.verified!==true||outcome.draft_id!==target.draft_id||outcome.sha256!==digest)fail('INTEGRITY',502);
   // The adapter commits its durable success audit together with the draft link.
   results.push({draft_id:target.draft_id,file_id:file.file_id,sha256:digest,status:outcome.duplicate?'duplicate':'attached',verified:true});
  }catch(e){const code=e instanceof BridgeError?e.code:'INTERNAL';results.push({draft_id:target.draft_id,file_id:file.file_id,status:'failed',code});try{await deps.audit({draft_id:target.draft_id,sha256:digest,status:'failed',code})}catch{/* Preserve the original failed result; live adapter must alert on audit sink outage. */}}
 }
 return {results,complete:results.every(r=>r.verified===true)};
}
