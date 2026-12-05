/* API boundary for V3.2. No credentials included. Live preview is read-only. */
'use strict';
class FanpageClient {
  constructor({transport, writable=false, ttl=30000, clock=()=>Date.now()}) {
    this.transport=transport; this.writable=writable; this.ttl=ttl; this.clock=clock;
    this.cache=null; this.pending=null; this.generation=0; this.mutating=false;
  }
  async list(force=false){
    if(this.pending)return this.pending;
    if(!force&&this.cache&&this.clock()-this.cache.at<this.ttl)return this.cache.items;
    const g=this.generation;
    const p=(async()=>{const rows=[];const seen=new Set();let cursor=null;let pages=0;this.truncated=false;do{const r=await this.transport('list_content',cursor?{limit:200,cursor}:{limit:200});if(!Array.isArray(r.items))throw Error('Phản hồi danh sách không hợp lệ');if(g!==this.generation)throw Error('Phiên dữ liệu đã thay đổi');for(const item of r.items){if(!item?.id||seen.has(item.id))continue;seen.add(item.id);rows.push(item)}cursor=r.next_cursor||null;pages++;if(!('next_cursor'in r)&&r.items.length>=200)this.truncated=true;}while(cursor&&pages<10);if(cursor)this.truncated=true;this.cache={at:this.clock(),items:rows};return rows;})();
    this.pending=p;try{return await p}finally{if(this.pending===p)this.pending=null}
  }
  clear(){this.generation++;this.cache=null;this.pending=null}
  async mutate(action,payload){
    if(!this.writable)throw Error('Preview chỉ đọc: không được thay đổi dữ liệu thật.');
    if(!['save_content','submit_content','review_content','reschedule_content','archive_content','restore_content'].includes(action))throw Error('Thao tác không cho phép');
    if(this.mutating)throw Error('Đang xử lý thao tác trước.');
    this.mutating=true;try{const generation=this.generation;const result=await this.transport(action,payload);if(generation!==this.generation)throw Error('Phiên dữ liệu đã thay đổi');if(!result?.item?.id)throw Error('Chưa xác nhận cập nhật từ API');this.clear();return result.item}finally{this.mutating=false}
  }
}
function makeHttpTransport(){throw Error('Kết nối dữ liệu Fanpage thật bị vô hiệu hóa ở Preview.');}
function safeAssetURL(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&['canva.link','www.canva.com','canva.com','dxoxpgudpuespexthacv.supabase.co'].includes(u.hostname)?u.href:null}catch{return null}}
function vnLocal(value){if(!value)return null;const d=new Date(value);if(!Number.isFinite(d.getTime()))return null;return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d).replace(' ','T')}
const STAGING_CONFIG=Object.freeze({url:'https://dxoxpgudpuespexthacv.supabase.co',publishableKey:'sb_publishable_enRGwpBkDHsGnWuizxTb0w_Tpw0g52m'});
async function loginStaging(email,password,fetcher=fetch){const c=new AbortController(),timer=setTimeout(()=>c.abort(),10000);try{const r=await fetcher(STAGING_CONFIG.url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:STAGING_CONFIG.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({email,password}),signal:c.signal,cache:'no-store'});if(!r.ok)throw Error('Đăng nhập STAGING thất bại ('+r.status+').');const d=await r.json();if(!d.access_token)throw Error('Phiên không hợp lệ');return d.access_token}finally{clearTimeout(timer)}}
function normalizeItem(raw,userId){const meta=raw.metadata&&typeof raw.metadata==='object'?raw.metadata:{};const level=String(meta.compliance?.overall||'NONE').toUpperCase();const valid=['PASS','WARNING','FAIL'].includes(level)?level:'NONE';const assets=Array.isArray(raw.media_assets)?raw.media_assets:[];return {...raw,title:String(raw.title||''),body:String(raw.body||''),level:meta.requires_compliance_check===true||meta.compliance?.stale_since?'NONE':valid,owner:raw.created_by===userId||raw.updated_by===userId?'me':'other',scheduled_at:vnLocal(raw.scheduled_at),media:assets.length>0,assets,sourceNotes:String(raw.source_notes||''),note:String(meta.compliance?.notes||'')}}
if(typeof module!=='undefined')module.exports={FanpageClient,makeHttpTransport,safeAssetURL,vnLocal,normalizeItem,loginStaging};
// Same-origin, loopback only. This adapter cannot reach a live project.
function makeIsolatedTransport(origin,token,role,fetcher=fetch){
 return async(action,payload={})=>{
  if(action==='logout')return {ok:true};
  if(!['me','list_content','dashboard','workspace','save_content','submit_content','review_content','reschedule_content','archive_content','restore_content'].includes(action))throw Error('Thao tác không được phép trong Preview.');
  const r=await fetcher(STAGING_CONFIG.url+'/functions/v1/fanpage-preview-v33',{method:'POST',headers:{apikey:STAGING_CONFIG.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...payload,action,preview_role:role}),signal:AbortSignal.timeout(10000),cache:'no-store'});
  let d;try{d=await r.json()}catch{throw Error('API trả dữ liệu không hợp lệ')};if(!r.ok){const e=Error(d.error||'API '+r.status);e.status=r.status;e.code=d.code;throw e}return d;
 }
}
async function loginIsolated(origin,role,email,password){const access_token=await loginStaging(email,password);const t=makeIsolatedTransport(origin,access_token,role);const me=await t('me');if(me.api_version!=='pg-isolated-v33'||me.member?.role!==role||me.user?.id!==role)throw Error('Không xác nhận được backend PostgreSQL cách ly.');return {...me,access_token,isolated:true};}
if(typeof module!=='undefined')Object.assign(module.exports,{makeIsolatedTransport,loginIsolated});
