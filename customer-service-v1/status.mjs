import {allowedOrigin,isProduction,endpoint,renderEnvironment} from './environment.mjs';
import {CONFIG} from '../config.js';
import {getSession,requireSession,login,clearSession} from './preview-auth.mjs';
const el=id=>document.getElementById(id),btn=el('refresh');
function pair(root,items){root.replaceChildren();for(const [label,val] of items){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(val);root.append(dt,dd);}}
const on=v=>v===true?'Bật':v===false?'Tắt':'Không xác định';
const money=v=>Number.isSafeInteger(Number(v))?Number(v).toLocaleString('vi-VN')+' đ':'Không xác định';
async function refresh(){btn.disabled=true;el('probe').disabled=true;el('free-controls').hidden=true;el('data').hidden=true;el('notice').textContent='Đang đọc dữ liệu...';try{
 if(!allowedOrigin(location.origin))throw Error('Môi trường không được hỗ trợ.');
 const s=requireSession();
 const r=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('status'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'status'}),cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(r.status===401){clearSession();showSession();} if(!r.ok)throw Error('Không đọc được backend (HTTP '+r.status+'). Kiểm tra phiên đăng nhập và quyền Owner/Admin.');
 const d=await r.json();if(d.mode!=='isolated_read_only'||!d.controls||!d.budget||!d.knowledge||!d.providers)throw Error('Phản hồi backend không hợp lệ.');
 const c=d.controls;
 pair(el('control'),[['AI toàn diện / mô hình ngoài hệ thống',on(c.live_enabled)],['Quyền xử lý dữ liệu ngoài hệ thống',isProduction()?'Tắt trên Production có kiểm soát':on(c.external_data_authorized)],['Tin nhắn (cấu hình mục tiêu)',on(c.messenger)],['Bình luận (cấu hình mục tiêu)',on(c.comment)],['Bán chéo (cấu hình mục tiêu)',on(c.cross_sell)],['Xác minh (cấu hình mục tiêu)',on(c.verify_online)],['Tự cải tiến (cấu hình mục tiêu)',on(c.learning)],['AI dự phòng tính phí trong Preview','Tắt · Free-only']]);
 pair(el('budget'),[['Hạn mức',money(c.cap_vnd)],['Đã chi theo sổ cái',money(d.budget.spent_vnd)],['Giữ chỗ',money(d.budget.reserved_vnd)]]);
 pair(el('knowledge'),[['Tri thức đã lưu',d.knowledge.total],['Tri thức công khai có hiệu lực',d.knowledge.effective],['Tri thức chờ duyệt',d.knowledge.pending],['Nhà cung cấp được cấu hình',d.providers.total],['Nhà cung cấp đủ điều kiện',d.providers.ready],['Đề xuất cải tiến chờ duyệt',d.learning.pending]]);
 el('data').hidden=false;const live=d.faq_live;el('faq-live-panel').hidden=!isProduction()||!live;if(live&&isProduction()){pair(el('faq-live'),[['Tự động FAQ',live.enabled?'Đã bật · chỉ khi đủ điều kiện':'Tắt'],['Hội thoại tiếp nối',on(live.enabled&&live.contextual_followup===true)],['Nhận diện cách hỏi tương đương',on(live.enabled&&live.public_query_variants===true)],['Nhu cầu cần RBO (chưa phân bổ)',live.stats.filter(x=>x.reason==='rbo_consent_required').reduce((n,x)=>n+Number(x.n),0)],['Messenger',on(live.messenger_effective)],['Bình luận',on(live.comment_effective)],['Lượt gửi được Meta xác nhận',live.stats.filter(x=>x.state==='sent').reduce((n,x)=>n+Number(x.n),0)],['Chờ người xử lý / không gửi',live.stats.filter(x=>x.state==='handoff').reduce((n,x)=>n+Number(x.n),0)],['Lý do dừng',live.enabled?'—':live.stop_reason]]);el('faq-pause').disabled=!live.enabled;}el('notice').textContent='Đã đọc dữ liệu thực tế. '+(live?.enabled?'FAQ tự động có điều kiện; AI toàn diện vẫn khóa.':'Chưa bật FAQ tự động.');
 el('provider').replaceChildren();if(isProduction()){el('provider-notice').textContent='Bản nháp nguyên văn và FAQ tự động giới hạn. Không gọi Groq từ Production.';el('free-controls').hidden=true;el('probe').hidden=true;return;}el('provider-notice').textContent='Đang kiểm tra điều kiện kết nối...';
 try{const pr=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('provider'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'readiness'}),cache:'no-store',signal:AbortSignal.timeout(12000)});if(!pr.ok)throw Error('HTTP '+pr.status);const p=await pr.json();el('free-controls').hidden=!p.can_attest;el('probe').disabled=!!p.probe||p.connection!=='connected'||!p.model_available||c.live_enabled||c.external_data_authorized;el('probe-result').textContent=p.probe?'Kết quả kiểm thử: '+({passed:'PASS',failed:'FAIL',reserved:'Đã giữ chỗ, chưa có kết quả',uncertain:'Chưa xác định'}[p.probe.state]||p.probe.state)+(p.probe.http_status?' · HTTP '+p.probe.http_status:''):'Chưa kiểm thử.';const connectionLabels={connected:'Kết nối thành công',missing_key:'Chưa có khóa',key_rejected:'Khóa bị từ chối',rate_limited:'Đạt giới hạn yêu cầu',provider_error:'Lỗi nhà cung cấp',network_error:'Lỗi kết nối',invalid_response:'Phản hồi không hợp lệ'};pair(el('provider'),[['Mô hình',p.model],['Khóa riêng đã cấu hình',on(p.key_configured)],['Kết nối Groq',connectionLabels[p.connection]||'Chưa xác minh'],['Mô hình có sẵn',on(p.model_available)],['Nhà cung cấp đã duyệt',on(p.provider_approved)],['Quyền gửi dữ liệu ra ngoài',on(p.external_data_authorized)],['Free-first đang sẵn sàng',on(p.free_ready)],['Xác nhận Free đến',p.free_expires_at?new Date(p.free_expires_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'Chưa xác nhận']]);el('provider-notice').textContent=p.connection==='connected'&&p.model_available&&p.provider_approved&&p.external_data_authorized&&p.free_ready?'Free-first sẵn sàng; mỗi lần gọi vẫn kiểm tra sổ chung. Chưa nghiệm thu bản nháp AI thật.':(p.connection==='connected'&&p.model_available?'Khóa kết nối thành công. Owner có thể xác nhận Groq Free ngay bên dưới; không tự nâng cấp hoặc fallback trả phí.':'Chưa xác minh kết nối hoặc chưa đủ điều kiện gọi API.');}catch{el('provider-notice').textContent='Không xác minh được trạng thái kết nối.';}
 }catch(e){el('notice').textContent=e instanceof Error?e.message:'Không đọc được dữ liệu.';}finally{btn.disabled=false;}}
btn.addEventListener('click',refresh);

function showSession(){const signed=!!getSession();el('login-panel').hidden=signed;el('logout').hidden=!signed;btn.disabled=!signed;if(!signed){el('data').hidden=true;el('free-controls').hidden=true;}}
el('login').addEventListener('click',async()=>{const button=el('login');button.disabled=true;el('login-notice').textContent='Đang xác thực...';try{await login(el('email').value.trim(),el('password').value);el('password').value='';el('login-notice').textContent='';showSession();await refresh();}catch(e){el('password').value='';el('login-notice').textContent=e instanceof Error?e.message:'Đăng nhập thất bại.';}finally{button.disabled=false;}});
el('logout').addEventListener('click',()=>{clearSession();showSession();el('notice').textContent='Đã kết thúc phiên trên AI Customer Center.';});
showSession();if(getSession())refresh();

el('probe').addEventListener('click',async()=>{if(isProduction())return;if(!window.confirm('Chạy một lần kiểm thử kỹ thuật Groq bằng câu hỏi cố định, giữ chỗ 5.000 đ trong ngân sách? Không gửi dữ liệu khách hàng.'))return;el('probe').disabled=true;el('probe-result').textContent='Đang kiểm thử...';try{const s=requireSession();const r=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('provider'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'probe',confirm:true}),cache:'no-store',signal:AbortSignal.timeout(30000)});const d=await r.json();if(!r.ok)throw Error(d.error||d.status||'HTTP '+r.status);await refresh();}catch(e){el('probe-result').textContent='Chưa xác nhận kết quả: '+(e instanceof Error?e.message:'Lỗi')+'. Tải trạng thái để kiểm tra; không tự thử lại.';}});

const flags=['confirm-free','confirm-retention','confirm-key','confirm-no-upgrade'];
function updateFreeButton(){el('free-activate').disabled=!getSession()||!flags.every(id=>el(id).checked);}
for(const id of flags)el(id).addEventListener('change',updateFreeButton);
async function freeAction(activate){
 if(isProduction())return;
 if(activate&&!flags.every(id=>el(id).checked))return;
 if(!activate&&!window.confirm('Tạm dừng Groq Free dùng chung tại các Preview?'))return;
 const b=el(activate?'free-activate':'free-pause');b.disabled=true;
 el('free-result').textContent='Đang kiểm tra...';
 try{
 const s=requireSession(),payload=activate?{action:'free_activate',confirm_free:true,confirm_retention:true,confirm_key:true,confirm_no_upgrade:true}:{action:'free_pause'};
 const r=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('provider'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(30000)});
 if(r.status===401){clearSession();showSession();}const d=await r.json();
 if(!r.ok)throw Error(d.error||d.status||'HTTP '+r.status);
 if(d.status!==(activate?'activated':'paused'))throw Error('Trạng thái chưa được xác nhận.');
 for(const id of flags)el(id).checked=false;
 await refresh();el('free-result').textContent=activate?'Đã xác nhận Free-first. Mở kho tri thức để tạo bản nháp.':'Đã tạm dừng Groq Free.';
 }catch(e){el('free-result').textContent=e instanceof Error?e.message:'Không xác nhận được.';}finally{el('free-pause').disabled=false;updateFreeButton();}
}
el('free-activate').addEventListener('click',()=>freeAction(true));el('free-pause').addEventListener('click',()=>freeAction(false));

renderEnvironment();

el('faq-pause').addEventListener('click',async()=>{if(!isProduction()||!confirm('Tạm dừng tự động trả lời FAQ cho cả hai kênh?'))return;el('faq-pause').disabled=true;try{const s=requireSession(),r=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('status'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'faq_pause',confirm:true}),cache:'no-store',signal:AbortSignal.timeout(15000)});const d=await r.json();if(!r.ok||d.paused!==true)throw Error(d.error||'Chưa xác nhận đã tắt');await refresh();el('notice').textContent='Đã tạm dừng FAQ tự động.';}catch(e){el('notice').textContent=e instanceof Error?e.message:'Chưa xác nhận.';el('faq-pause').disabled=false;}});
