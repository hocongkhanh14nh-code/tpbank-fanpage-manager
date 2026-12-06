import {CONFIG} from '../config.js';
import {getSession,requireSession,login,clearSession} from './preview-auth.mjs';
const el=id=>document.getElementById(id),btn=el('refresh');
function pair(root,items){root.replaceChildren();for(const [label,val] of items){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(val);root.append(dt,dd);}}
const on=v=>v===true?'Bật':v===false?'Tắt':'Không xác định';
const money=v=>Number.isSafeInteger(Number(v))?Number(v).toLocaleString('vi-VN')+' đ':'Không xác định';
async function refresh(){btn.disabled=true;el('data').hidden=true;el('notice').textContent='Đang đọc dữ liệu...';try{
 if(location.origin!=='https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app')throw Error('Chỉ truy cập từ Deploy Preview 5.');
 const s=requireSession();
 const r=await fetch(CONFIG.supabaseUrl+'/functions/v1/fanpage-care-v1-status',{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'status'}),cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(r.status===401){clearSession();showSession();} if(!r.ok)throw Error('Không đọc được backend (HTTP '+r.status+'). Kiểm tra phiên đăng nhập và quyền Owner/Admin.');
 const d=await r.json();if(d.mode!=='isolated_read_only'||!d.controls||!d.budget||!d.knowledge||!d.providers)throw Error('Phản hồi backend không hợp lệ.');
 const c=d.controls;
 pair(el('control'),[['Gửi tin thật',on(c.live_enabled)],['Quyền xử lý dữ liệu ngoài hệ thống',on(c.external_data_authorized)],['Tin nhắn (cấu hình mục tiêu)',on(c.messenger)],['Bình luận (cấu hình mục tiêu)',on(c.comment)],['Bán chéo (cấu hình mục tiêu)',on(c.cross_sell)],['Xác minh (cấu hình mục tiêu)',on(c.verify_online)],['Tự cải tiến (cấu hình mục tiêu)',on(c.learning)],['AI dự phòng (cấu hình mục tiêu)',on(c.allow_fallback)]]);
 pair(el('budget'),[['Hạn mức',money(c.cap_vnd)],['Đã chi theo sổ cái',money(d.budget.spent_vnd)],['Giữ chỗ',money(d.budget.reserved_vnd)]]);
 pair(el('knowledge'),[['Tri thức đã lưu',d.knowledge.total],['Tri thức công khai có hiệu lực',d.knowledge.effective],['Tri thức chờ duyệt',d.knowledge.pending],['Nhà cung cấp được cấu hình',d.providers.total],['Nhà cung cấp đủ điều kiện',d.providers.ready],['Đề xuất cải tiến chờ duyệt',d.learning.pending]]);
 el('data').hidden=false;el('notice').textContent='Đã đọc dữ liệu thực tế. Chưa tích hợp gửi tin thật.';
 el('provider').replaceChildren();el('provider-notice').textContent='Đang kiểm tra điều kiện kết nối...';
 try{const pr=await fetch(CONFIG.supabaseUrl+'/functions/v1/fanpage-care-v1-provider',{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'readiness'}),cache:'no-store',signal:AbortSignal.timeout(12000)});if(!pr.ok)throw Error('HTTP '+pr.status);const p=await pr.json();const connectionLabels={connected:'Kết nối thành công',missing_key:'Chưa có khóa',key_rejected:'Khóa bị từ chối',rate_limited:'Đạt giới hạn yêu cầu',provider_error:'Lỗi nhà cung cấp',network_error:'Lỗi kết nối',invalid_response:'Phản hồi không hợp lệ'};pair(el('provider'),[['Mô hình',p.model],['Khóa riêng đã cấu hình',on(p.key_configured)],['Kết nối Groq',connectionLabels[p.connection]||'Chưa xác minh'],['Mô hình có sẵn',on(p.model_available)],['Nhà cung cấp đã duyệt',on(p.provider_approved)],['Quyền gửi dữ liệu ra ngoài',on(p.external_data_authorized)],['Giá và giới hạn chi tiêu đã xác minh',on(p.billing_ready)]]);el('provider-notice').textContent=p.connection==='connected'&&p.model_available&&p.provider_approved&&p.external_data_authorized&&p.billing_ready?'Đủ điều kiện cấu hình sơ bộ; chưa nghiệm thu API.':(p.connection==='connected'&&p.model_available?'Khóa kết nối thành công; vẫn khóa tạo bản nháp đến khi đủ điều kiện.':'Chưa xác minh kết nối hoặc chưa đủ điều kiện gọi API.');}catch{el('provider-notice').textContent='Không xác minh được trạng thái kết nối.';}
 }catch(e){el('notice').textContent=e instanceof Error?e.message:'Không đọc được dữ liệu.';}finally{btn.disabled=false;}}
btn.addEventListener('click',refresh);

function showSession(){const signed=!!getSession();el('login-panel').hidden=signed;el('logout').hidden=!signed;btn.disabled=!signed;if(!signed)el('data').hidden=true;}
el('login').addEventListener('click',async()=>{const button=el('login');button.disabled=true;el('login-notice').textContent='Đang xác thực...';try{await login(el('email').value.trim(),el('password').value);el('password').value='';el('login-notice').textContent='';showSession();await refresh();}catch(e){el('password').value='';el('login-notice').textContent=e instanceof Error?e.message:'Đăng nhập thất bại.';}finally{button.disabled=false;}});
el('logout').addEventListener('click',()=>{clearSession();showSession();el('notice').textContent='Đã kết thúc phiên trên AI Customer Center.';});
showSession();if(getSession())refresh();
