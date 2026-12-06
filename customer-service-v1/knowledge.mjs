import {CONFIG} from '../config.js';
const el=id=>document.getElementById(id);
function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
async function api(body){if(location.origin!=='https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app')throw Error('Chỉ sử dụng Preview 5.');
let s;try{s=JSON.parse(localStorage.getItem('fm.session.v1'));}catch{}
const last=Number(localStorage.getItem('fm.lastActive.v1')||0);
if(!s?.access_token||!Number.isFinite(s.expires_at)||s.expires_at<=Date.now()+1000||!Number.isFinite(last)||last<=0||Date.now()-last>CONFIG.idleMinutes*60000)throw Error('Hãy đăng nhập lại trên Fanpage Manager Preview.');
const r=await fetch(CONFIG.supabaseUrl+'/functions/v1/fanpage-care-v1-knowledge',{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(20000)});
const d=await r.json();if(!r.ok)throw Error(d.error||'HTTP '+r.status);return d;}
let busy=false;
async function load(propose){if(busy)return;busy=true;el('load').disabled=true;el('notice').textContent='Đang xử lý...';el('sources').replaceChildren();el('rows').replaceChildren();
try{if(propose)await api({action:'propose',source:propose});const d=await api({action:'list'});
for(const s of d.sources){const section=node('div','');section.append(node('p',s.question));const a=node('a','Xem nguồn chính thức');a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';section.append(a);const b=node('button','Xác minh và tạo đề xuất chờ duyệt');b.type='button';b.addEventListener('click',()=>load(s.id));section.append(b);el('sources').append(section);}
if(!d.rows.length)el('rows').append(node('p','Chưa có kiến thức được lưu.'));
for(const r of d.rows){const box=node('section','');box.append(node('h2',r.question),node('p',r.answer),node('p','Phiên bản '+r.version+' · '+r.status),node('p','SHA-256: '+r.source_hash));el('rows').append(box);}
el('notice').textContent=propose?'Đã xử lý đề xuất. Không tự động duyệt.':'Đã đọc dữ liệu thực tế.';
}catch(e){el('notice').textContent=e instanceof Error?e.message:'Không đọc được dữ liệu.';}finally{busy=false;el('load').disabled=false;}}
el('load').addEventListener('click',()=>load());
