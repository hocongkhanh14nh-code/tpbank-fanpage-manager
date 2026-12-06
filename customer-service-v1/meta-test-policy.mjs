// Test-only event policy: exact public FAQ test command, one specified test actor per channel.
export const TEST_TEXT='CARE V1 QA: QR Vạn năng TPBank là gì?';
export const QUESTION='QR Vạn năng TPBank là gì?';
export const ID=/^[0-9]{1,30}$/;
export const TARGET=/^[0-9]{1,30}(?:_[0-9]{1,30})?$/;
export function fresh(v,now=Date.now()){const n=Number(v);const t=n>0?(n<1e12?n*1000:n):NaN;return Number.isFinite(t)&&t<=now+120000&&t>=now-600000?t:null;}
export function testEvents(payload,page,actors,now=Date.now()){
 if(!ID.test(page)||payload?.object!=='page'||!Array.isArray(payload.entry)||payload.entry.length>50)return [];
 const out=[];
 for(const e of payload.entry){
  if(String(e.id)!==page)continue;
  for(const m of (Array.isArray(e.messaging)?e.messaging:[]).slice(0,50)){
   const a=String(m.sender?.id||''),t=fresh(m.timestamp,now),mid=m.message?.mid;
   if(!ID.test(actors.messenger||'')||a!==actors.messenger||a===page||String(m.recipient?.id)!==page||m.message?.is_echo||m.message?.text!==TEST_TEXT||typeof mid!=='string'||!mid||mid.length>256||!t)continue;
   out.push({channel:'messenger',key:'m:'+mid,actor:a,target:a,time:t});
  }
  for(const c of (Array.isArray(e.changes)?e.changes:[]).slice(0,50)){
   const v=c.value,a=String(v?.from?.id||''),target=String(v?.comment_id||''),t=fresh(v?.created_time,now);
   if(c.field!=='feed'||v?.item!=='comment'||v.verb!=='add'||!ID.test(actors.comment||'')||a!==actors.comment||a===page||!TARGET.test(target)||v.message!==TEST_TEXT||!t)continue;
   out.push({channel:'comment',key:'c:'+target,actor:a,target,time:t});
  }
 }
 return out.slice(0,20);
}
export function channelEnabled(c,ch){return c?.live_enabled===false&&['messenger','comment'].includes(ch)&&c[ch]===true;}
export function scopesReady(ch,scopes){const req=ch==='messenger'?['pages_manage_metadata','pages_messaging']:ch==='comment'?['pages_manage_metadata','pages_read_engagement','pages_read_user_content','pages_manage_engagement']:null;return !!req&&Array.isArray(scopes)&&req.every(x=>scopes.includes(x));}
export function metaRequest(version,page,event,answer,actors){
 if(!/^v\d{1,2}\.\d$/.test(version)||!ID.test(page)||!event||event.actor!==actors[event.channel]||event.actor===page||typeof answer!=='string'||!answer.trim()||answer.length>1500)return null;
 const root='https://graph.facebook.com/'+version+'/';
 const text='[TPBank AI — KIỂM THỬ] '+answer;
 if(event.channel==='messenger'&&ID.test(event.target)&&event.target===event.actor)return {url:root+page+'/messages',body:{recipient:{id:event.target},messaging_type:'RESPONSE',message:{text}}};
 if(event.channel==='comment'&&TARGET.test(event.target))return {url:root+event.target+'/comments',body:{message:text}};
 return null;
}
