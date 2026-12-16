// Prototype server-side module, no UI/deploy. Never expose token or pending state to browser.
// Only interactive owner-initiated read-only connection; no scheduling or live writes.
import { randomBytes, createHash } from 'node:crypto';
export const ENDPOINTS = Object.freeze({
 issuer:'https://ai.metricool.com', resource:'https://ai.metricool.com/mcp',
 metadata:'https://ai.metricool.com/.well-known/oauth-authorization-server',
 authorization:'https://app.metricool.com/oauth/authorize',
 token:'https://app.metricool.com/oauth/token', register:'https://app.metricool.com/oauth/register'
});
const SCOPE='mcp:read', ttl=5*60*1000;
function assert(ok,reason){if(!ok)throw new Error(reason)}
function owner(actor){assert(actor?.role==='owner'&&actor.active===true&&typeof actor.id==='string'&&actor.id.length>0&&typeof actor.sessionId==='string'&&actor.sessionId.length>0,'OWNER_SESSION_REQUIRED')}
function opaque(){return randomBytes(32).toString('base64url')}
function boundCallback(url,origin){const u=new URL(url);assert(u.origin===origin&&u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/metricool/oauth/callback','INVALID_CALLBACK');return u.href}
export function validateMetadata(m){
 assert(m?.issuer===ENDPOINTS.issuer&&m.authorization_endpoint===ENDPOINTS.authorization&&m.token_endpoint===ENDPOINTS.token&&m.registration_endpoint===ENDPOINTS.register,'METADATA_ENDPOINT_MISMATCH');
 assert(m.scopes_supported?.includes(SCOPE)&&m.grant_types_supported?.includes('authorization_code')&&m.grant_types_supported?.includes('refresh_token')&&m.code_challenge_methods_supported?.includes('S256')&&m.token_endpoint_auth_methods_supported?.includes('none'),'METADATA_CAPABILITY_MISSING');return true;
}
async function json(fetcher,url,init={}){
 let r;try{r=await fetcher(url,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});}catch{throw Error('PROVIDER_NETWORK_ERROR')}
 assert(r.ok,'PROVIDER_HTTP_'+r.status);let v;try{v=await r.json()}catch{throw Error('PROVIDER_INVALID_JSON')}return v;
}
// Adapter store must be server-side; real store requires encrypted tokens and atomic single-use consume.
// In-memory adapter below is intentionally test-only.
export class MemoryMockStore{
 #states=new Map();#tokens=new Map();
 async saveState(key,value){this.#states.set(key,value)}
 async consumeState(key,actor,now){const r=this.#states.get(key);if(!r||r.actorId!==actor.id||r.sessionId!==actor.sessionId)return null;this.#states.delete(key);return r.expiresAt>now?r:null}
 async saveToken(key,value){this.#tokens.set(key,value)}
 async token(key){return this.#tokens.get(key)}
}
export async function beginReadConnection({actor,origin,callback,store,fetcher=fetch,now=Date.now()}){
 owner(actor);const redirect=boundCallback(callback,origin);validateMetadata(await json(fetcher,ENDPOINTS.metadata));
 const c=await json(fetcher,ENDPOINTS.register,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({client_name:'TPBank Phu Quoc - interactive MCP read-only evaluation',redirect_uris:[redirect],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none',scope:SCOPE})});
 assert(typeof c.client_id==='string'&&c.client_id.length>0&&(!c.token_endpoint_auth_method||c.token_endpoint_auth_method==='none'),'INVALID_CLIENT_REGISTRATION');
 assert(!c.scope||c.scope===SCOPE,'UNEXPECTED_REGISTERED_SCOPE');
 const state=opaque(),verifier=opaque(),challenge=createHash('sha256').update(verifier).digest('base64url');
 await store.saveState(state,{actorId:actor.id,sessionId:actor.sessionId,redirect,clientId:c.client_id,verifier,expiresAt:now+ttl});
 const u=new URL(ENDPOINTS.authorization);u.search=new URLSearchParams({response_type:'code',client_id:c.client_id,redirect_uri:redirect,scope:SCOPE,state,code_challenge:challenge,code_challenge_method:'S256',resource:ENDPOINTS.resource}).toString();
 return {authorizationUrl:u.href};
}
function safeToken(t){assert(t?.token_type?.toLowerCase()==='bearer'&&typeof t.access_token==='string'&&t.access_token.length>0,'INVALID_TOKEN');assert(!t.scope||t.scope===SCOPE,'UNEXPECTED_TOKEN_SCOPE');return {accessToken:t.access_token,refreshToken:t.refresh_token||null,scope:SCOPE,expiresIn:t.expires_in??null}}
export async function finishReadConnection({actor,params,store,fetcher=fetch,now=Date.now()}){
 owner(actor);assert(typeof params?.state==='string'&&params.state.length>0,'STATE_REQUIRED');const s=await store.consumeState(params.state,actor,now);assert(s,'STATE_INVALID_EXPIRED_OR_REPLAYED');
 assert(!params.error&&typeof params.code==='string'&&params.code.length>0,'AUTHORIZATION_NOT_GRANTED');assert(!params.iss||params.iss===ENDPOINTS.issuer,'ISSUER_MISMATCH');
 const t=safeToken(await json(fetcher,ENDPOINTS.token,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:s.clientId,redirect_uri:s.redirect,code:params.code,code_verifier:s.verifier,resource:ENDPOINTS.resource})}));
 await store.saveToken(actor.id,{...t,clientId:s.clientId});return {connected:true,scope:SCOPE};
}
// Refresh only on explicit owner request in this prototype; not a scheduled background action.
export async function refreshReadConnection({actor,store,fetcher=fetch}){
 owner(actor);const old=await store.token(actor.id);assert(old?.refreshToken&&old.scope===SCOPE,'REAUTHORIZATION_REQUIRED');
 const t=safeToken(await json(fetcher,ENDPOINTS.token,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:old.clientId,refresh_token:old.refreshToken,resource:ENDPOINTS.resource})}));
 await store.saveToken(actor.id,{...t,refreshToken:t.refreshToken||old.refreshToken,clientId:old.clientId});return {connected:true,scope:SCOPE};
}
// Limited compatibility probe: legacy initialize + list tools, JSON response only.
// Production needs maintained MCP SDK supporting negotiated versions and SSE, not this probe.
export async function listReadConnectionTools({actor,store,fetcher=fetch}){
 owner(actor);const t=await store.token(actor.id);assert(t?.accessToken&&t.scope===SCOPE,'REAUTHORIZATION_REQUIRED');
 let session,version;let id=0;
 async function rpc(method,params={},notification=false){
  assert(['initialize','notifications/initialized','tools/list'].includes(method),'METHOD_NOT_ALLOWED');
  const headers={'content-type':'application/json','accept':'application/json, text/event-stream','authorization':'Bearer '+t.accessToken};if(session)headers['Mcp-Session-Id']=session;if(version)headers['MCP-Protocol-Version']=version;
  const req={jsonrpc:'2.0',method,params,...(notification?{}:{id:++id})};let r;try{r=await fetcher(ENDPOINTS.resource,{method:'POST',headers,body:JSON.stringify(req),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)})}catch{throw Error('MCP_NETWORK_ERROR')}
  assert(r.ok,'MCP_HTTP_'+r.status);if(notification){assert(r.status===202,'MCP_NOTIFICATION_UNSUPPORTED');return}
  assert((r.headers.get('content-type')||'').includes('application/json'),'MCP_TRANSPORT_REQUIRES_SDK');const data=await r.json();assert(data?.jsonrpc==='2.0'&&data.id===req.id&&!data.error&&data.result,'MCP_RPC_ERROR');session=r.headers.get('mcp-session-id')||session;return data.result;
 }
 const init=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'TPBank interactive MCP diagnostic',version:'0.1.0'}});version=init.protocolVersion;assert(['2025-11-25','2025-06-18','2025-03-26'].includes(version),'MCP_VERSION_REQUIRES_SDK');await rpc('notifications/initialized',{},true);const listed=await rpc('tools/list');assert(Array.isArray(listed.tools),'MCP_INVALID_TOOL_LIST');return {connected:true,protocolVersion:version,toolNames:listed.tools.map(x=>x.name).filter(x=>typeof x==='string'),paginated:!!listed.nextCursor};
}
