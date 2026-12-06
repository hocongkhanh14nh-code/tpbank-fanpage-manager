import {CONFIG} from '../config.js';
const el=id=>document.getElementById(id),btn=el('refresh');
function pair(root,items){root.replaceChildren();for(const [label,val] of items){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(val);root.append(dt,dd);}}
const on=v=>v===true?'Bật':v===false?'Tắt':'Không xác định';
const money=v=>Number.isSafeInteger(Number(v))?Number(v).toLocaleString('vi-VN')+' đ':'Không xác định';
async function refresh(){btn.disabled=true;el('data').hidden=true;el('notice').textContent='Đang đọc dữ liệu...';try{
 if(location.origin!=='https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app')throw Error('Chỉ truy cập từ Deploy Preview 5.');
 let s;try{s=JSON.parse(localStorage.getItem('fm.session.v1'));}catch{}
 const last=Number(localStorage.getItem('fm.lastActive.v1')||0);
 if(!s?.access_token||!Number.isFinite(s.expires_at)||s.expires_at<=Date.now()+1000||!Number.isFinite(last)||last<=0||Date.now()-last>CONFIG.idleMinutes*60000)throw Error('Hãy đăng nhập lại trên Fanpage Manager Preview.');
 const r=await fetch(CONFIG.supabaseUrl+'/functions/v1/fanpage-care-v1-status',{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'status'}),cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('Không đọc được backend (HTTP '+r.status+'). Kiểm tra phiên đăng nhập và quyền Owner/Admin.');
 const d=await r.json();if(d.mode!=='isolated_read_only'||!d.controls||!d.budget||!d.knowledge||!d.providers)throw Error('Phản hồi backend không hợp lệ.');
 const c=d.controls;
 pair(el('control'),[['Gửi tin thật',on(c.live_enabled)],['Quyền xử lý dữ liệu ngoài hệ thống',on(c.external_data_authorized)],['Tin nhắn (cấu hình mục tiêu)',on(c.messenger)],['Bình luận (cấu hình mục tiêu)',on(c.comment)],['Bán chéo (cấu hình mục tiêu)',on(c.cross_sell)],['Xác minh (cấu hình mục tiêu)',on(c.verify_online)],['Tự cải tiến (cấu hình mục tiêu)',on(c.learning)],['AI dự phòng (cấu hình mục tiêu)',on(c.allow_fallback)]]);
 pair(el('budget'),[['Hạn mức',money(c.cap_vnd)],['Đã chi theo sổ cái',money(d.budget.spent_vnd)],['Giữ chỗ',money(d.budget.reserved_vnd)]]);
 pair(el('knowledge'),[['Tri thức đã lưu',d.knowledge.total],['Tri thức công khai có hiệu lực',d.knowledge.effective],['Tri thức chờ duyệt',d.knowledge.pending],['Nhà cung cấp được cấu hình',d.providers.total],['Nhà cung cấp đủ điều kiện',d.providers.ready],['Đề xuất cải tiến chờ duyệt',d.learning.pending]]);
 el('data').hidden=false;el('notice').textContent='Đã đọc dữ liệu thực tế. Chưa tích hợp gửi tin thật.';
 el('provider').replaceChildren();el('provider-notice').textContent='Đang kiểm tra điều kiện kết nối...';
 try{const pr=await fetch(CONFIG.supabaseUrl+'/functions/v1/fanpage-care-v1-provider',{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'readiness'}),cache:'no-store',signal:AbortSignal.timeout(12000)});if(!pr.ok)throw Error('HTTP '+pr.status);const p=await pr.json();pair(el('provider'),[['Mô hình',p.model],['Khóa riêng đã cấu hình',on(p.key_configured)],['Nhà cung cấp đã duyệt',on(p.provider_approved)],['Quyền gửi dữ liệu ra ngoài',on(p.external_data_authorized)],['Giá và giới hạn chi tiêu đã xác minh',on(p.billing_ready)]]);el('provider-notice').textContent=p.key_configured&&p.provider_approved&&p.external_data_authorized&&p.billing_ready?'Đủ điều kiện cấu hình sơ bộ; chưa nghiệm thu API.':'Chưa đủ điều kiện gọi API.';}catch{el('provider-notice').textContent='Không xác minh được trạng thái kết nối.';}
 }catch(e){el('notice').textContent=e instanceof Error?e.message:'Không đọc được dữ liệu.';}finally{btn.disabled=false;}}
btn.addEventListener('click',refresh);
