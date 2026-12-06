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
async function load(propose,review){if(busy)return;busy=true;el('load').disabled=true;el('notice').textContent='Đang xử lý...';el('sources').replaceChildren();el('rows').replaceChildren();
try{if(review)await api(review);if(propose)await api({action:'propose',source:propose});const d=await api({action:'list'});
for(const s of d.sources){const section=node('div','');section.append(node('p',s.question));const a=node('a','Xem nguồn chính thức');a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';section.append(a);const b=node('button','Xác minh và tạo đề xuất chờ duyệt');b.type='button';b.addEventListener('click',()=>load(s.id));section.append(b);el('sources').append(section);}
if(!d.rows.length)el('rows').append(node('p','Chưa có kiến thức được lưu.'));
for(const r of d.rows){const box=node('section','');box.append(node('h2',r.question),node('p',r.answer),node('p','Phiên bản '+r.version+' · '+r.status),node('p','SHA-256: '+r.source_hash));const link=node('a','Đối chiếu nguồn TPBank');if(/^https:\/\/(?:www\.)?tpb\.vn\//.test(r.source_url)){link.href=r.source_url;link.target='_blank';link.rel='noopener noreferrer';box.append(link);}
if(r.status==='pending'||r.status==='approved'){
 const reviewBtn=(action,label)=>{const b=node('button',label);b.type='button';b.addEventListener('click',()=>{if(!window.confirm(action==='approve'?'Xác nhận đã đọc nguồn, đối chiếu nội dung, phạm vi công bố và điều kiện áp dụng?':'Xác nhận thay đổi trạng thái phiên bản này?'))return;const payload={action,id:r.id,hash:r.source_hash,confirm:true};if(action==='approve'){const d=box.querySelector('input');if(!d?.value){el('notice').textContent='Chọn ngày hết hiệu lực.';return;}payload.validUntil=d.value+'T23:59:59+07:00';}load(null,payload);});box.append(b);};
 if(r.status==='pending'){if(['faq','product','service'].includes(r.category)){const l=node('label','Ngày hết hiệu lực (tối đa 30 ngày)');const d=document.createElement('input');d.type='date';d.setAttribute('aria-label','Ngày hết hiệu lực');l.append(d);box.append(l);reviewBtn('approve','Phê duyệt phiên bản');}reviewBtn('reject','Từ chối');}else reviewBtn('revoke','Thu hồi kiến thức');}
el('rows').append(box);}
el('notice').textContent=propose?'Đã xử lý đề xuất. Không tự động duyệt.':'Đã đọc dữ liệu thực tế.';
}catch(e){el('notice').textContent=e instanceof Error?e.message:'Không đọc được dữ liệu.';}finally{busy=false;el('load').disabled=false;}}
el('load').addEventListener('click',()=>load());

el('retrieve').addEventListener('click',async()=>{const b=el('retrieve');b.disabled=true;el('results').textContent='Đang tra cứu...';try{const d=await api({action:'retrieve',query:'QR Vạn năng'});el('results').replaceChildren();if(!d.rows?.length)el('results').append(node('p','Chưa có tri thức đã duyệt và còn hiệu lực.'));for(const r of d.rows||[]){const p=node('p',r.question+' — '+r.answer+' · Phiên bản '+r.version);el('results').append(p);}}catch(e){el('results').textContent=e instanceof Error?e.message:'Không tra cứu được.';}finally{b.disabled=false;}});
