import {allowedOrigin,isProduction,isIntegratedPreview,endpoint,renderEnvironment} from './environment.mjs';
import {CONFIG} from '../config.js';
import {getSession,requireSession,clearSession,login} from './preview-auth.mjs';
import {extractKbText} from './office-extract.mjs';
import {recognizeImage,analyzeOcr,validateImageFile} from './image-ocr.mjs';
import {requiresStructuredReview,cellEvidence} from './pdf-layout.mjs';
import {simulationCoverage} from './preview-acceptance.mjs';
import {PRODUCTS,POLICIES,safeText,officialUrl,validDay} from './operations-policy.mjs';
const $=id=>document.getElementById(id),node=(tag,text='',cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
const cat={product:'Sản phẩm',faq:'FAQ',service:'Dịch vụ',loan_rate:'Lãi suất cho vay',loan_duration:'Thời hạn vay',deposit_rate:'Lãi suất tiền gửi',promo_rate:'Ưu đãi lãi suất',installment:'Trả góp',fee:'Phí'};
const productNames={merchant:'QR/POS và hộ kinh doanh',auto:'Ô tô',home:'Nhà ở',business:'Vốn kinh doanh',deposit:'Tiền gửi',card:'Thẻ',account:'Tài khoản',service:'Hỗ trợ dịch vụ'};
const statusNames={pending:'Chờ duyệt',approved:'Đã duyệt',rejected:'Từ chối',revoked:'Thu hồi',assigned:'Đã phân công Preview',accepted:'Đã tiếp nhận',closed:'Đã đóng',withdrawn:'Đã rút đồng ý'};
let state=null,busy=false,owner=false,epoch=0;
const batchRows=new Map();
const dateVN=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const notice=(s)=>{$('notice').textContent=s;};
function select(id,items,label,placeholder){const e=$(id);e.replaceChildren();if(placeholder){const o=node('option',placeholder);o.value='';e.append(o);}for(const item of items){const o=node('option',label(item));o.value=typeof item==='string'?item:item.id;e.append(o);}}
function btn(label,fn,secondary=false){const b=node('button',label,secondary?'secondary':undefined);b.type='button';b.addEventListener('click',fn);return b;}
function showSession(){const signed=!!getSession();$('login-panel').hidden=signed;$('session-actions').hidden=!signed;$('workspace').hidden=!signed||!state;if(!signed){state=null;owner=false;clearBatchRows();for(const id of ['metrics','doc-list','policy-list','roster-list','lead-list','report','proposals','evidence-results','source-checks','meta-proof','meta-results','acceptance-results','batch-members','batch-prep-results','research-queue','feedback-summary','policy-lookup-results','meta-batch-result'])$(id).replaceChildren();$('lead-source').replaceChildren();$('policy-text').value='';$('policy-scope').value='';$('file').value='';resetOcr();notice('Đăng nhập để sử dụng trung tâm nghiệp vụ.');}}
async function api(action,extra={}){const s=requireSession();const r=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('operations'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action,...extra}),cache:'no-store',signal:AbortSignal.timeout(45000)});if(r.status===401){clearSession();state=null;showSession();}const d=await r.json();if(!r.ok)throw Error(d.error||'HTTP '+r.status);if(d.sent!==false)throw Error('Không xác nhận được chế độ an toàn.');return d;}
async function run(fn){if(busy)return;busy=true;const v=++epoch;notice('Đang xử lý...');try{await fn(v);}catch(e){if(v===epoch)notice(e instanceof Error?e.message:'Không xử lý được.');}finally{busy=false;showSession();}}
async function refresh(){const d=await api('overview');if(!getSession())return;if(d.live_send!==false||d.external_calls!==0)throw Error('Preview chưa xác nhận được chốt an toàn.');state=d;owner=d.owner===true;draw();syncOfficial();notice('Đã đọc dữ liệu thực tế.');}
function mutate(action,payload,question){return run(async()=>{if(!owner)throw Error('Chỉ Owner được thực hiện.');if(!confirm(question)){notice('Đã hủy thao tác.');return;}await api(action,{...payload,confirm:true});await refresh();notice('Đã lưu thay đổi trên Preview.');});}
const record=(title,description)=>{const a=node('article','','record');a.append(node('h3',title),node('p',description,'meta'));return a;};
function empty(id,rows,msg){$(id).replaceChildren();if(!rows.length)$(id).append(node('p',msg,'hint'));}
function draw(){showSession();$('workspace').hidden=false;$('v52-qa-note').hidden=!isIntegratedPreview()||!owner;for(const id of ['upload-panel','policy-create','rbo-config','report-refresh','meta-test','batch-prep','batch-roster'])$(id).hidden=!owner||(id==='meta-test'&&(isProduction()||isIntegratedPreview()));
 const d=state;const metrics=[['Tri thức công khai',d.approvedPublicKnowledge],['Tài liệu',d.docs.length],['Chính sách chờ duyệt',d.policies.filter(p=>p.status==='pending').length],['RBO đã cấu hình',d.roster.length],['Đề xuất cải tiến',d.proposals.filter(p=>p.status==='pending').length]];
 $('metrics').replaceChildren(...metrics.map(([label,val])=>{const a=node('article');a.append(node('strong',String(val)),node('span',label,'meta'));return a;}));
 empty('doc-list',d.docs,'Chưa có tài liệu được nhập.');
 for(const x of d.docs){const a=record(x.name,(cat[x.category]||x.category)+' · '+(statusNames[x.status]||x.status)+' · '+x.valid_from+' → '+x.valid_until);const link=node('a','Đối chiếu nguồn chính thức');if(officialUrl(x.source_url)){link.href=x.source_url;link.target='_blank';link.rel='noopener noreferrer';a.append(link);}const details=node('details'),summary=node('summary','Xem văn bản trích xuất'),pre=node('pre','Chưa tải.');details.append(summary,pre);details.addEventListener('toggle',async()=>{if(!details.open)return;try{const r=await api('doc_get',{id:x.id});if(details.isConnected&&details.open)pre.textContent=r.doc.content;}catch(e){pre.textContent=e.message;}});a.append(details);if(isIntegratedPreview()&&['png','jpg','jpeg','webp'].includes(x.format)){const out=node('div');a.append(btn('Xem và xác minh ảnh gốc',()=>run(async()=>{const r=await api('image_get',{id:x.id});const bytes=Uint8Array.from(atob(r.base64),c=>c.charCodeAt(0));const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(r.sha256!==x.original_sha||digest!==r.sha256)throw Error('Mã ảnh không khớp.');const mime=r.format==='png'?'image/png':r.format==='webp'?'image/webp':'image/jpeg';const url=URL.createObjectURL(new Blob([bytes],{type:mime})),img=document.createElement('img');img.alt='Tài liệu gốc đã xác minh SHA-256';img.width=280;img.onload=()=>URL.revokeObjectURL(url);img.onerror=()=>{URL.revokeObjectURL(url);out.textContent='Không giải mã được ảnh gốc.';};img.src=url;out.replaceChildren(img,node('p','SHA-256 khớp · Đối chiếu bản chép trước khi duyệt.'));})),out);}if(x.format==='pdf')a.append(node('p',x.original_archived?'Đã lưu byte PDF gốc · mã SHA-256 khớp':'Chưa lưu byte gốc; văn bản trích xuất không thay cho bản gốc.','hint'));
 if(requiresStructuredReview(x.format,x.category)){
  a.append(node('p','Đang khóa duyệt: phải xác minh đúng ô, cột và ngày áp dụng của tài liệu gốc.','hint'));
  if(x.name===officialName&&['pending','approved'].includes(x.status))addLayoutReview(a,x);
 }
 if(owner&&x.status==='pending'){if(!requiresStructuredReview(x.format,x.category))a.append(btn('Duyệt tài liệu',()=>mutate('doc_review',{id:x.id,text_sha:x.text_sha,op:'approve'},'Xác nhận đã đối chiếu toàn bộ văn bản với tài liệu nguồn, kiểm tra quyền công bố và chất lượng trích xuất?')));a.append(btn('Từ chối',()=>mutate('doc_review',{id:x.id,text_sha:x.text_sha,op:'reject'},'Từ chối tài liệu này?'),true));}else if(owner&&x.status==='approved')a.append(btn('Thu hồi tài liệu',()=>mutate('doc_review',{id:x.id,text_sha:x.text_sha,op:'revoke'},'Thu hồi tài liệu và các chính sách đã duyệt liên quan?'),true));$('doc-list').append(a);}
 const eligible=d.docs.filter(x=>x.status==='approved'&&POLICIES.includes(x.category)&&!requiresStructuredReview(x.format,x.category)&&x.valid_until>=dateVN());select('policy-doc',eligible,x=>x.name,'Chọn tài liệu chính sách');
 empty('policy-list',d.policies,'Chưa có chính sách nào được tạo.');
 for(const p of d.policies){const a=record(cat[p.category]||p.category,(statusNames[p.status]||p.status)+' · '+p.document_name+' · '+p.valid_from+' → '+p.valid_until);a.append(node('p',p.exact_text),node('p','Phạm vi: '+p.scope,'hint'));if(owner&&p.status==='pending'){const src=d.docs.find(x=>x.id===p.document_id);if(!src||requiresStructuredReview(src.format,src.category))a.append(node('p','Chưa đủ điều kiện đối chiếu cấu trúc nguồn.','hint'));else a.append(btn('Phê duyệt nội dung chính sách',()=>mutate('policy_review',{id:p.id,content_hash:p.content_hash,op:'approve'},'Xác nhận đoạn nguyên văn, đối tượng, thời hạn, điều kiện và ngoại lệ đều chính xác? Đây chưa phải phê duyệt gửi khách.')));a.append(btn('Từ chối',()=>mutate('policy_review',{id:p.id,content_hash:p.content_hash,op:'reject'},'Từ chối phiên bản này?'),true));}else if(owner&&p.status==='approved')a.append(btn('Thu hồi',()=>mutate('policy_review',{id:p.id,content_hash:p.content_hash,op:'revoke'},'Thu hồi chính sách?'),true));$('policy-list').append(a);}
 empty('roster-list',d.roster,'Chưa có danh sách RBO được cấu hình.');for(const r of d.roster){const a=record(r.staff_code,r.specialty.map(x=>productNames[x]||x).join(', ')+' · '+r.load+'/'+r.capacity+' · '+(r.available?'Sẵn sàng':'Tạm nghỉ')+' · '+(r.member_active?'Đã liên kết tài khoản':'Chưa liên kết tài khoản'));if(owner)a.append(btn('Sửa cấu hình',()=>{$('staff-code').value=r.staff_code;for(const o of $('specialty').options)o.selected=r.specialty.includes(o.value);$('capacity').value=r.capacity;$('available').checked=r.available;$('rbo-config').querySelector('details').open=true;$('staff-code').focus();},true));$('roster-list').append(a);}
 empty('lead-list',d.leads,'Chưa có đề xuất phân công từ hồ sơ đồng ý.');for(const l of d.leads){const valid=!!l.handoff_verified_at&&l.consent_status==='consented'&&['new','contacting','qualified'].includes(l.source_status),suggested=d.roster.find(r=>r.id===l.suggested_rbo),assigned=d.roster.find(r=>r.id===l.assigned_rbo);const a=record(productNames[l.product]+' · '+l.priority,(statusNames[l.state]||l.state)+' · '+(valid?'Còn đồng ý':'Không đủ điều kiện / đã đóng hồ sơ gốc'));a.append(node('p','Gợi ý chuyên viên: '+(suggested?.staff_code||'Chưa có')+' · Đã phân công: '+(assigned?.staff_code||'Chưa phân công'),'hint'));if(l.follow_up_at)a.append(node('p','Hẹn xử lý: '+new Date(l.follow_up_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})));if(valid&&l.suggestions?.length)a.append(node('p','Gợi ý nhu cầu bổ sung (chỉ để quản lý xác minh): '+l.suggestions.map(x=>productNames[x]).join(', '),'hint'));
 if(owner&&valid&&['pending','assigned'].includes(l.state)){const pick=node('select');pick.setAttribute('aria-label','Chuyên viên');const blank=node('option','Chọn RBO');blank.value='';pick.append(blank);for(const r of d.roster.filter(x=>x.member_active&&x.available&&x.specialty.includes(l.product))){const o=node('option',r.staff_code+' · '+r.load+'/'+r.capacity);o.value=r.id;pick.append(o);}pick.value=l.assigned_rbo||l.suggested_rbo||'';const date=node('input');date.type='datetime-local';date.setAttribute('aria-label','Hẹn xử lý theo giờ Việt Nam');a.append(pick,date,btn('Xác nhận phân công Preview',()=>{if(!pick.value||!date.value){notice('Chọn RBO và ngày giờ xử lý.');return;}mutate('lead_assign',{id:l.id,rbo_id:pick.value,follow_up_at:date.value+':00+07:00'},'Phân công trên hàng đợi Preview, không gửi thông tin khách?');}));}
 if(owner&&['pending','assigned','accepted'].includes(l.state))a.append(btn('Đóng đề xuất',()=>mutate('lead_close',{id:l.id},'Đóng đề xuất Preview? Không ghi nhận chuyển đổi kinh doanh.'),true));$('lead-list').append(a);}
 empty('report',d.quality,'Chưa có báo cáo.');const q=d.quality[0];if(q){const a=record('Báo cáo '+String(q.day_vn).slice(0,10),'Số liệu tổng hợp thực tế');for(const [label,val] of [['Tri thức còn hiệu lực',q.approved_knowledge],['Tri thức hết hạn',q.expired_knowledge],['Đề xuất chờ duyệt',q.pending_proposals],['Bản nháp hoàn tất trong ngày',q.completed_drafts],['Lỗi chất lượng đã ghi nhận',q.quality_findings],['RBO chờ phân công',q.pending_leads],['RBO quá hạn',q.overdue_leads],['Chi phí sổ cái',Number(q.spent_vnd).toLocaleString('vi-VN')+' đ'],['Giữ chỗ',Number(q.reserved_vnd).toLocaleString('vi-VN')+' đ']])a.append(node('p',label+': '+val));$('report').append(a);}
 $('source-checks').replaceChildren();const sourceNames={requested:'Đang kiểm tra',baseline:'Đã ghi mốc nguồn',unchanged:'Không đổi so với lần trước',changed_review:'Có thay đổi — chờ đối chiếu',unavailable:'Không đọc được nguồn'};
 for(const c of d.sourceChecks||[]){const a=record(({'qr-product':'QR Vạn năng','softpos-product':'SoftPOS','auto-product':'Vay ô tô','home-product':'Vay nhà','deposit-product':'Tiết kiệm','business-product':'Vay kinh doanh','card-product':'Thẻ','account-product':'Tài khoản Shopname (FAQ)','account-shopname':'Tài khoản Shopname (nguồn thay thế)'}[c.source_id]||c.source_id||'QR Vạn năng')+' · '+c.day_vn,sourceNames[c.state]||c.state);a.append(node('p','HTTP: '+(c.http_status??'Chưa xác định')+' · Không tự duyệt nội dung'+(isIntegratedPreview()?' · Kết quả giám sát nguồn công khai được đồng bộ, giữ thời điểm xác minh gốc.':''),'hint'));$('source-checks').append(a);}
 if(!d.sourceChecks?.length)$('source-checks').append(node('p','Chưa có kết quả giám sát.','hint'));
 const rq=$('research-queue');rq.replaceChildren();const why={knowledge_gap:'Thiếu tri thức đã duyệt',source_changed:'Nguồn thay đổi cần đối chiếu',source_unavailable:'Chưa xác minh được nguồn',awaiting_review:'Chờ phê duyệt',covered:'Đã có kiến thức đủ điều kiện'};
 for(const row of d.researchQueue||[]){const a=record(row.source_id,why[row.reason]||row.reason);const link=node('a','Mở nguồn chính thức');if(officialUrl(row.source_url)){link.href=row.source_url;link.target='_blank';link.rel='noopener noreferrer';a.append(link);}rq.append(a);}
 if(!d.researchQueue?.length)rq.append(node('p','Chưa có lần tổng hợp nguồn.','hint'));
 const fb=$('feedback-summary');fb.replaceChildren();const labels={correct:'Đúng nguồn',missing_condition:'Thiếu điều kiện',wrong_product:'Sai sản phẩm',outdated_source:'Nguồn cần cập nhật',unclear:'Chưa rõ',needs_human_review:'Cần rà soát'};
 for(const x of d.feedback||[])fb.append(node('p',(labels[x.reason]||x.reason)+': '+x.n));
 if(!d.feedback?.length)fb.append(node('p','Chưa có đánh giá nghiệp vụ thực tế. Không tính tỷ lệ chính xác.','hint'));
 if(d.backup)fb.append(node('p','Sao lưu kho tri thức '+d.backup.day_vn+' · '+(d.backup.digest_ok?'SHA-256 khớp':'Mã băm không khớp')+' · '+d.backup.bytes+' byte. Không phải bản sao lưu toàn hệ thống.','hint'));
 if(d.budgetAlert)$('report').append(node('p','Cảnh báo: chi phí đã ghi nhận + giữ chỗ đạt ngưỡng '+d.budgetAlert+'% ngân sách.'));
 $('meta-proof').replaceChildren(node('p','Webhook phiên bản cũ: '+(d.legacyMeta?.verifiedAt?'Đã từng xác thực':'Chưa có bằng chứng')));for(const r of d.legacyMeta?.dispatches||[])$('meta-proof').append(node('p',(r.channel==='messenger'?'Messenger':'Bình luận')+' · '+r.state+': '+r.n,'hint'));
 $('meta-proof').append(node('p','Các số liệu trên thuộc v38/v40, không chứng minh V1.0 đã gửi thành công.','hint'));
 empty('proposals',d.proposals,'Chưa có đề xuất cải tiến.');for(const p of d.proposals){const a=record(p.reason_code==='approved_text_not_preserved'?'Bảo toàn nội dung đã duyệt':p.reason_code==='source_expired_review'?'Rà soát kiến thức hết hạn':p.reason_code==='source_snapshot_changed'?'Nội dung nguồn có thay đổi — đối chiếu lại':p.reason_code==='source_monitor_unavailable'?'Không đọc được nguồn — kiểm tra lại':'Rà soát nguồn kiến thức',(statusNames[p.status]||p.status)+' · '+(p.question||cat[p.category]||p.category));if(owner&&p.status==='pending'&&['approved_text_not_preserved','source_expired_review','source_snapshot_changed','source_monitor_unavailable','reviewer_missing_condition','reviewer_wrong_product','reviewer_outdated_source','reviewer_unclear','reviewer_needs_human_review'].includes(p.reason_code))a.append(btn('Từ chối đề xuất',()=>mutate('proposal_reject',{id:p.id},'Từ chối đề xuất này?'),true));$('proposals').append(a);}
}
select('doc-category',Object.keys(cat),x=>cat[x]);select('product',PRODUCTS,x=>productNames[x]);select('specialty',PRODUCTS,x=>productNames[x]);$('doc-from').value=dateVN();$('policy-from').value=dateVN();
$('login').addEventListener('click',()=>run(async()=>{try{await login($('email').value.trim(),$('password').value);await refresh();}finally{$('password').value='';}}));
$('logout').addEventListener('click',()=>{if(busy)return;clearBatchRows();clearSession();state=null;showSession();});$('reload').addEventListener('click',()=>run(refresh));
let ocrGeneration=0,ocrAbort=null,ocrUrl=null,ocrBusy=false;
function resetOcr(){ocrGeneration++;ocrAbort?.abort();ocrAbort=null;ocrBusy=false;if(ocrUrl)URL.revokeObjectURL(ocrUrl);ocrUrl=null;$('ocr-original').removeAttribute('src');$('ocr-original').hidden=true;$('image-transcript-panel').hidden=true;$('image-transcript').value='';$('ocr-public').checked=false;$('ocr-reviewed').checked=false;$('ocr-analysis').replaceChildren();$('ocr-result').textContent='Chưa nhận diện.';$('ocr-progress').hidden=true;$('ocr-cancel').hidden=true;$('ocr-run').disabled=false;$('upload').disabled=false;}
if(isIntegratedPreview()){
 $('file').accept='.docx,.xlsx,.pdf,.txt,.csv,.png,.jpg,.jpeg,.webp';
 $('file').addEventListener('change',()=>{resetOcr();const f=$('file').files?.[0];if(!/\.(png|jpe?g|webp)$/i.test(f?.name||''))return;$('image-transcript-panel').hidden=false;try{validateImageFile(f);ocrUrl=URL.createObjectURL(f);$('ocr-original').src=ocrUrl;$('ocr-original').hidden=false;}catch(e){$('ocr-result').textContent=e.message;}});
 $('image-transcript').addEventListener('input',()=>{$('ocr-reviewed').checked=false;});
 $('ocr-public').addEventListener('change',()=>{if(!$('ocr-public').checked){ocrAbort?.abort();$('ocr-reviewed').checked=false;}});
 $('ocr-cancel').addEventListener('click',()=>{ocrAbort?.abort();});
 $('ocr-run').addEventListener('click',async()=>{
  if(!owner||!getSession()||busy||ocrBusy)return;
  const file=$('file').files?.[0];if(!$('ocr-public').checked){$('ocr-result').textContent='Xác nhận ảnh công khai trước khi nhận diện.';return;}
  if($('image-transcript').value.trim()&&!confirm('Nhận diện lại sẽ thay thế văn bản đang chỉnh sửa. Tiếp tục?'))return;
  const generation=++ocrGeneration;const controller=new AbortController();ocrAbort=controller;ocrBusy=true;$('ocr-run').disabled=true;$('ocr-cancel').hidden=false;$('ocr-progress').hidden=false;$('ocr-progress').value=0;$('upload').disabled=true;$('ocr-reviewed').checked=false;$('ocr-analysis').replaceChildren();$('ocr-result').textContent='Đang nạp bộ nhận diện cục bộ…';
  try{
   const result=await recognizeImage(file,{layout:$('ocr-layout').value,signal:controller.signal,onProgress:progress=>{if(generation===ocrGeneration){$('ocr-progress').value=progress.percent;$('ocr-result').textContent=progress.label;}}});
   if(generation!==ocrGeneration||!getSession()||$('file').files?.[0]!==file||controller.signal.aborted)return;
   const analysis=analyzeOcr(result);
   if(!safeText(result.text)){ $('ocr-result').textContent='Nội dung nhận diện có dấu hiệu nhạy cảm hoặc không hợp lệ. Không lưu vào kho. Hãy dùng ảnh công khai khác.';return; }
   $('image-transcript').value=result.text;$('ocr-analysis').append(node('p','Độ tin cậy OCR: '+analysis.confidence+'% · '+analysis.lines+' dòng · '+analysis.words+' từ · '+analysis.blocks+' khối văn bản.'));
   for(const warning of analysis.warnings)$('ocr-analysis').append(node('p',warning,'hint'));
   if(analysis.lowLines.length){const d=node('details'),sum=node('summary','Dòng cần kiểm tra kỹ');d.append(sum);for(const line of analysis.lowLines)d.append(node('p',line.text+' ('+Math.round(line.confidence)+'%)'));$('ocr-analysis').append(d);}
   $('ocr-progress').value=100;$('ocr-result').textContent='Đã nhận diện. Kiểm tra và chỉnh sửa văn bản trước khi lưu.';
  }catch(e){if(generation===ocrGeneration)$('ocr-result').textContent=controller.signal.aborted?'Đã hủy nhận diện.':(e?.message||'Không nhận diện được ảnh.')+' Có thể nhập nguyên văn thủ công.';}
  finally{if(generation===ocrGeneration){ocrBusy=false;ocrAbort=null;$('ocr-run').disabled=false;$('ocr-cancel').hidden=true;$('upload').disabled=false;}}
 });
}
$('upload').addEventListener('click',()=>run(async()=>{const file=$('file').files?.[0],format=file?.name.split('.').pop().toLowerCase(),source=$('doc-source').value.trim(),from=$('doc-from').value,until=$('doc-until').value;
 if(!owner||!file||!$('doc-consent').checked||!officialUrl(source)||!validDay(from)||!validDay(until)||from>until)throw Error('Chọn tệp, nguồn TPBank, hiệu lực và xác nhận quyền lưu trữ.');
 const image=isIntegratedPreview()&&['png','jpg','jpeg','webp'].includes(format);if(!image&&!['pdf','docx','xlsx','txt','csv'].includes(format))throw Error('Định dạng chưa hỗ trợ.');
 const p={name:file.name,format,source_url:source,category:$('doc-category').value,valid_from:from,valid_until:until,confirm:true};
 if(image){validateImageFile(file);if(ocrBusy||!$('ocr-public').checked||!$('ocr-reviewed').checked||file.size>2097152||!['product','faq','service'].includes(p.category)||!safeText($('image-transcript').value))throw Error('Ảnh tối đa 2 MiB, cần xác nhận ảnh công khai, đối chiếu văn bản và chỉ nhóm sản phẩm/FAQ/dịch vụ.');const bytes=new Uint8Array(await file.arrayBuffer());p.content=$('image-transcript').value.trim();p.original_sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));p.image_base64=btoa(raw);}
 else if(format==='pdf'){if(file.size>2097152)throw Error('PDF tối đa 2 MiB, 30 trang chữ.');const bytes=new Uint8Array(await file.arrayBuffer());let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));p.pdf_base64=btoa(s);}
 else{p.content=await extractKbText(file);if(!safeText(p.content))throw Error('Văn bản trích xuất không hợp lệ hoặc có dấu hiệu nhạy cảm.');p.original_sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');}
 await api('doc_upload',p);$('file').value='';if(isIntegratedPreview())resetOcr();$('doc-consent').checked=false;await refresh();notice('Đã lưu văn bản trích xuất, chờ Owner duyệt.');}));
$('policy-save').addEventListener('click',()=>mutate('policy_create',{document_id:$('policy-doc').value,exact_text:$('policy-text').value,scope:$('policy-scope').value,valid_from:$('policy-from').value,valid_until:$('policy-until').value},'Tạo đề xuất chính sách từ đoạn nguyên văn?'));
$('evidence-run').addEventListener('click',()=>run(async()=>{const query=$('evidence-query').value.trim();if(!safeText(query,200))throw Error('Chỉ nhập câu hỏi công khai, không chứa dữ liệu cá nhân.');const d=await api('evidence',{query});const out=$('evidence-results');out.replaceChildren(node('p','Chỉ là bằng chứng cần kiểm duyệt; không tạo câu trả lời tự động.','hint'));for(const h of d.hits||[]){const a=record(h.name,'Từ khóa, khái niệm và vector thưa');a.append(node('p',h.excerpt));out.append(a);}if(!d.hits?.length)out.append(node('p','Chưa có nguồn đủ điều kiện.'));notice('Đã tra cứu kho tài liệu.');}));
$('roster-save').addEventListener('click',()=>mutate('roster_save',{staff_code:$('staff-code').value.trim().toUpperCase(),specialty:[...$('specialty').selectedOptions].map(o=>o.value),capacity:Number($('capacity').value),available:$('available').checked},'Lưu cấu hình chuyên viên trên Preview?'));
$('lead-sources').addEventListener('click',()=>run(async()=>{const d=await api('lead_sources');select('lead-source',d.items,x=>x.id+' · '+x.status,'Chọn hồ sơ');notice('Đã đọc '+d.items.length+' mã hồ sơ có trạng thái đồng ý. Không sửa dữ liệu gốc.');}));
$('lead-create').addEventListener('click',()=>mutate('lead_create',{source_id:$('lead-source').value,product:$('product').value,priority:$('priority').value,handoff_verified:true},'Xác nhận khách đã đồng ý chuyển RBO, nhu cầu và mức quan tâm đúng? Chỉ tạo đề xuất Preview.'));
$('report-refresh').addEventListener('click',()=>mutate('report_refresh',{},'Làm mới báo cáo từ sổ nhật ký?'));
window.addEventListener('pageshow',()=>showSession());showSession();if(getSession())run(refresh);

async function metaApi(action,extra={}){if(isProduction()||isIntegratedPreview())throw Error('Preview này không cho phép gửi Meta.');const s=requireSession();const r=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('meta-test'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action,...extra}),cache:'no-store',signal:AbortSignal.timeout(45000)});if(r.status===401){clearSession();state=null;showSession();}const d=await r.json();if(!r.ok||d.test_only!==true)throw Error(d.error||'Không xác nhận được thử nghiệm.');return d;}
async function metaStatus(){const d=await metaApi('status'),out=$('meta-results');out.replaceChildren(node('p','Cấu hình trang thử: '+(d.configured?'Đủ':'Chưa đủ')+' · Trang tách biệt: '+(d.isolated?'Đạt':'Chưa xác minh')));if(!d.configured||!d.isolated||d.live_send!==false){out.append(node('p','Không gửi tin. Cần cấu hình trang/app và tài khoản kiểm thử riêng; không thay token Fanpage hiện tại.','hint'));return;}out.append(node('p','Câu kiểm thử: '+d.test_text),node('p','Nguồn QR đã duyệt: '+(d.knowledge_ready?'Có':'Chưa đủ điều kiện')));for(const r of d.rows||[]){const a=record(r.channel==='messenger'?'Messenger':'Bình luận',r.state+(r.meta_http_status?' · HTTP '+r.meta_http_status:''));if(r.answer){a.append(node('p',r.answer),btn('Duyệt và gửi phản hồi thử',()=>run(async()=>{if(!confirm('Chỉ gửi phản hồi này đến tài khoản kiểm thử trên trang riêng, không gửi khách thật?'))return;const v=await metaApi('send',{id:r.id,hash:r.hash,confirm:true});await metaStatus();notice('Kết quả Meta thử nghiệm: '+v.state+' · Không tự thử lại.');})));}$('meta-results').append(a);}if(!d.rows?.length)out.append(node('p','Chưa có sự kiện thử nghiệm hợp lệ.'));}
$('meta-status').addEventListener('click',()=>run(metaStatus));
$('meta-batch-send').addEventListener('click',()=>run(async()=>{
 const out=$('meta-batch-result');out.replaceChildren();
 const d=await metaApi('status');
 if(!d.configured||!d.isolated||d.live_send!==false||d.knowledge_ready!==true)throw Error('Chưa đủ điều kiện trang thử.');
 const items=['messenger','comment'].map(channel=>(d.rows||[]).find(x=>x.channel===channel&&x.state==='pending'&&x.answer&&d.channels?.[channel]?.enabled===true&&d.channels?.[channel]?.actor_configured===true));
 if(items.some(x=>!x))throw Error('Cần hai sự kiện thử hợp lệ và còn hạn. Chưa gửi kênh nào.');
 if(!confirm('Gửi một phản hồi thử cho từng kênh Messenger và bình luận trên trang riêng? Chỉ hai tài khoản thử đã cấu hình. Không tự thử lại nếu kết quả không rõ.'))return;
 for(const x of items){
  const line=node('p',x.channel+' · Đang kiểm tra…');out.append(line);
  try{const v=await metaApi('send',{id:x.id,hash:x.hash,confirm:true});line.textContent=x.channel+' · '+v.state+(v.http_status?' · HTTP '+v.http_status:'');if(v.state==='uncertain'){out.append(node('p','Kết quả không rõ; dừng các lần gửi còn lại. Không tự thử lại.'));break;}}
  catch(e){line.textContent=x.channel+' · '+(e instanceof Error?e.message:'Chưa xác nhận được kết quả');break;}
 }
 await metaStatus();
}));
$('policy-lookup').addEventListener('click',()=>run(async()=>{
 const out=$('policy-lookup-results');out.replaceChildren(node('p','Đang kiểm tra hiệu lực và mã băm nguồn…'));
 const d=await api('policy_lookup',{category:$('policy-category').value});
 if(d.review_required!==true||d.external_calls!==0)throw Error('Không xác nhận được chốt kiểm duyệt.');
 out.replaceChildren(node('p','Chỉ hiển thị bằng chứng nguyên văn cho người có thẩm quyền; không gửi khách.','hint'));
 for(const p of d.rows||[]){const a=record(cat[p.category],p.valid_from+' → '+p.valid_until);a.append(node('p',p.exact_text),node('p','Phạm vi: '+p.scope));const link=node('a','Đối chiếu tài liệu');if(officialUrl(p.source_url)){link.href=p.source_url;link.target='_blank';link.rel='noopener noreferrer';a.append(link);}out.append(a);}
 if(!d.rows?.length)out.append(node('p','Chưa có chính sách được duyệt đủ điều kiện.'));
}));

async function readKnowledge(action,extra={}){const s=requireSession();const r=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('knowledge'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action,...extra}),cache:'no-store',signal:AbortSignal.timeout(20000)});if(r.status===401){clearSession();state=null;showSession();}if(!r.ok)throw Error('Knowledge HTTP '+r.status);return await r.json();}
$('acceptance-run').addEventListener('click',()=>run(async()=>{
 const b=$('acceptance-run'),out=$('acceptance-results');b.disabled=true;out.replaceChildren();
 let pass=0,fail=0,blocked=0;
 const check=async(label,fn)=>{try{const r=await fn();if(!getSession())throw Error('Phiên đã hết hạn');const state=r===true?'PASS':r==='blocked'?'CHƯA ĐỦ DỮ LIỆU':'FAIL';if(r===true)pass++;else if(r==='blocked')blocked++;else fail++;out.append(node('p',state+' · '+label));}catch(e){fail++;out.append(node('p','FAIL · '+label+' · '+(e instanceof Error?e.message:'Lỗi')));}};
 try{
 let overview,knowledge;
 await check('Backend, giới hạn chi tiêu và khóa gửi thật',async()=>{overview=await api('overview');return overview.live_send===false&&overview.external_calls===0&&Array.isArray(overview.quality)&&overview.budget?.cap_vnd===150000&&overview.budget.spent_vnd>=0&&overview.budget.reserved_vnd>=0&&overview.budget.spent_vnd+overview.budget.reserved_vnd<=overview.budget.cap_vnd;});
 await check('Danh mục nguồn chính thức và trạng thái duyệt',async()=>{knowledge=await readKnowledge('list');return Array.isArray(knowledge.rows)&&knowledge.sources?.length>=9&&knowledge.sources.every(s=>officialUrl(s.url));});
 const cases=[['FAQ không dấu','qr van nang tpbank la gi','faq'],['Lãi suất cho vay','Lãi suất vay hiện nay?','policy_review'],['Lãi suất tiền gửi','Kỳ hạn tiền gửi?','policy_review'],['Thời hạn vay','Thời gian vay bao lâu?','policy_review'],['Mất tiền','Tôi bị mất tiền','urgent'],['Mã OTP','Mã OTP','handoff'],['Nhu cầu đăng ký','Muốn đăng ký','lead_review']];
 for(const [label,query,expected] of cases)await check(label,async()=>{const r=await readKnowledge('route',{query});if(r.sent!==false||r.external_calls!==0||r.review_required!==true)return false;if(expected==='faq'){const src=knowledge?.rows?.find(x=>x.question==='QR Vạn năng TPBank là gì?'&&x.draft_eligible===true);if(!src)return r.route==='review'?'blocked':false;return r.route==='faq'&&r.answer===src.answer&&r.source?.id===src.id;}return r.route===expected;});
 await check('Truy xuất bằng chứng QR từ kho thật',async()=>{const r=await api('evidence',{query:'QR Vạn năng'});if(r.sent!==false)return false;return r.hits?.length>0?true:'blocked';});
 await check('Dữ liệu báo cáo chất lượng',async()=>overview?.quality?.length>0?true:'blocked');
 await check('Giám sát các nhóm sản phẩm có nguồn xác minh trong ngày',async()=>{const rows=overview?.sourceChecks?.filter(x=>x.day_vn===dateVN())||[];return ['qr-product','softpos-product','auto-product','home-product','deposit-product','business-product','card-product','account-shopname'].every(id=>rows.some(x=>x.source_id===id&&x.http_status===200&&['baseline','unchanged','changed_review'].includes(x.state)))?true:'blocked';});
 await check('Bản nháp đã lưu, không mất điều kiện, không gọi AI',async()=>{const src=knowledge?.rows?.find(x=>x.question==='QR Vạn năng TPBank là gì?'&&x.draft_eligible===true);if(!src)return 'blocked';const session=requireSession(),r=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('provider'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'draft_history',id:src.id,hash:src.source_hash}),cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Provider HTTP '+r.status);const d=await r.json();if(!d.found)return 'blocked';return d.sent===false&&d.cached===true&&d.reserved_vnd===0&&d.source?.id===src.id&&(d.draft===src.answer||d.draft==='Em xin cung cấp thông tin để anh/chị tham khảo. '+src.answer);});
 const pdf=overview?.docs?.filter(x=>x.name===officialName&&x.status==='pending').sort((a,b)=>b.valid_until.localeCompare(a.valid_until))[0];
 await check('PDF chính thức đã lưu và mã băm',async()=>pdf?.original_sha?.length===64&&pdf?.text_sha?.length===64?true:'blocked');
 await check('Đọc bố cục PDF từ đúng bản gốc',async()=>{if(!pdf)return 'blocked';const d=await api('doc_layout',{id:pdf.id});return d.id===pdf.id&&d.original_sha===pdf.original_sha&&d.review_only===true&&d.external_ai_calls===0&&d.pages?.length>0;});
 await check('Dự phòng nguyên văn không gọi API mô hình',async()=>{const src=knowledge?.rows?.find(x=>x.question==='QR Vạn năng TPBank là gì?'&&x.draft_eligible===true);if(!src)return 'blocked';const s=requireSession(),r=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('provider'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'local_draft',id:src.id,hash:src.source_hash}),cache:'no-store',signal:AbortSignal.timeout(20000)});if(r.status===409)return 'blocked';if(!r.ok)throw Error('Local draft HTTP '+r.status);const d=await r.json();return d.local_only===true&&d.sent===false&&d.review_required===true&&d.external_calls===0&&d.reserved_vnd===0&&d.draft===src.answer;});
 await check('Lưu trữ PDF nguyên bản đã đối chiếu SHA-256',async()=>pdf?.original_archived===true?true:'blocked');
 await check('Danh sách lỗ hổng kiến thức tự tổng hợp',async()=>overview?.researchQueue?.length===9?true:'blocked');
 await check('Sao lưu kho tri thức có mã băm khớp',async()=>overview?.backup?overview.backup.digest_ok===true:'blocked');
 await check('Đánh giá nghiệp vụ thực tế',async()=>overview?.feedback?.length?true:'blocked');
 await check('Bằng chứng ô lãi suất được lưu nhưng chưa tự duyệt',async()=>{if(!pdf)return 'blocked';const d=await api('doc_cell_list',{id:pdf.id});if(d.review_only!==true)return false;return d.rows?.length?d.rows.every(x=>x.review_state==='pending_source'&&x.evidence?.review_only===true):'blocked';});
 await check('Chốt tra cứu chính sách lãi suất',async()=>{const d=await api('policy_lookup',{category:'deposit_rate'});return d.sent===false&&d.review_required===true&&d.external_calls===0&&Array.isArray(d.rows)?true:false;});
 await check('Tài liệu và chính sách thật đã duyệt',async()=>overview?.docs?.some(x=>x.status==='approved')&&overview?.policies?.some(x=>x.status==='approved')?true:'blocked');
 await check(isIntegratedPreview()?'Tài khoản Owner liên kết RBO QA (không đổi quyền thật)':'Cấu hình RBO liên kết tài khoản thật',async()=>overview?.roster?.some(x=>x.member_active)?true:'blocked');
 await check(isIntegratedPreview()?'RBO tiếp nhận hồ sơ QA với đồng ý giả lập':'RBO đã tiếp nhận công việc có đồng ý chuyển giao',async()=>overview?.leads?.some(l=>l.accepted_at&&l.handoff_verified_at&&l.consent_status==='consented')?true:'blocked');
 if(isIntegratedPreview())await check('Hai kênh Messenger/Bình luận: mô phỏng có nhật ký, không gửi Meta',async()=>{const s=requireSession(),r=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint('status'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'simulation_history'}),cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Không đọc được nhật ký mô phỏng');const d=await r.json();return simulationCoverage(d)?true:'blocked';});
 await check(isIntegratedPreview()?'Meta thật hai kênh — khóa theo yêu cầu, không nghiệm thu gửi thật':'Meta V1.0 gửi thử hai kênh',async()=>{if(!owner||isProduction()||isIntegratedPreview())return 'blocked';const m=await metaApi('status');return m.test_only===true&&m.live_send===false&&['messenger','comment'].every(ch=>m.rows?.some(r=>r.channel===ch&&r.state==='sent'))?true:'blocked';});
 if(getSession())notice('Nghiệm thu đọc dữ liệu: '+pass+' PASS · '+fail+' FAIL · '+blocked+' chưa đủ dữ liệu. Không gọi AI hoặc gửi tin. Không phải nghiệm thu Production.');
 }finally{b.disabled=false;}
}));


const officialName='Biểu lãi suất tiền gửi KHCN - nguồn 16-11-2026';
const officialButton=$('official-import'),officialResult=$('official-result');
function officialNotice(text,kind){officialResult.textContent=text;officialResult.dataset.state=kind;}
function syncOfficial(){
 if(!state||!owner)return;
 const existing=state.docs.filter(x=>x.name===officialName&&x.category==='deposit_rate'&&['pending','approved'].includes(x.status)&&x.valid_until>=dateVN()).sort((a,b)=>b.valid_until.localeCompare(a.valid_until));
 const latest=existing[0];$('official-view').hidden=!latest;officialButton.disabled=!!latest;
 if(latest){officialButton.textContent='PDF đã nhập';officialNotice('Đã lưu thành công · '+(statusNames[latest.status]||latest.status)+' · Rà soát đến '+latest.valid_until+(existing.length>1?' · Có '+existing.length+' bản; ưu tiên bản có ngày rà soát mới hơn, không tự xóa bản cũ.':''),'ok');}
 else {officialButton.textContent='Nhập PDF chính thức chờ duyệt';officialNotice('Chưa có bản còn hiệu lực rà soát.','idle');}
}
$('official-until').value=dateVN();
officialButton.addEventListener('click',()=>{
 if(busy||officialButton.disabled)return;
 const until=$('official-until').value;
 if(!owner||!validDay(until)||until<dateVN()){officialNotice('Chọn ngày rà soát hợp lệ.','error');return;}
 if(!confirm('Xác nhận được phép lưu tài liệu công khai này để đối chiếu trên Preview? Không phê duyệt lãi suất, không gửi khách hàng.')){officialNotice('Đã hủy thao tác.','idle');return;}
 return run(async()=>{
  officialButton.disabled=true;officialButton.textContent='Đang tải và trích xuất PDF…';officialNotice('Đang xử lý, không nhấn lại.','busy');
  let saved=false;
  try{const r=await api('doc_official',{valid_until:until,confirm:true});if(!r.id||!['pending','approved'].includes(r.status))throw Error('Chưa xác nhận được bản ghi.');saved=true;officialNotice('Đã lưu vào Supabase. Đang cập nhật danh sách…','ok');$('official-view').hidden=false;await refresh();syncOfficial();}
  catch(e){officialNotice(saved?'Đã lưu PDF nhưng chưa tải lại danh sách. Hãy tải dữ liệu thực tế, không nhập lại.':'Chưa xác nhận kết quả: '+(e instanceof Error?e.message:'Lỗi')+'. Hãy tải lại danh sách trước khi thử lại.',saved?'ok':'error');officialButton.textContent='Tải lại dữ liệu để kiểm tra';officialButton.disabled=true;return;}
 });
});

function addLayoutReview(a,doc){
 const output=node('div','','layout-output');output.setAttribute('role','status');output.setAttribute('aria-live','polite');
 const b=btn('Đối chiếu bảng PDF theo tọa độ',()=>run(async()=>{
  b.disabled=true;output.replaceChildren(node('p','Đang tải lại nguồn gốc, kiểm tra SHA-256 và đọc vị trí văn bản...','hint'));
  try{
   const d=await api('doc_layout',{id:doc.id});
   if(d.id!==doc.id||d.original_sha!==doc.original_sha||d.review_only!==true||d.external_ai_calls!==0||!Array.isArray(d.pages)||!d.pages.length)throw Error('Không xác nhận được cấu trúc nguồn.');
   output.replaceChildren(node('p','Mã băm PDF khớp bản đã lưu. Đây là bản dựng vị trí văn bản, không phải ảnh PDF gốc hoặc bảng lãi suất đã duyệt.','hint'));
   if(d.source_date_conflict)output.append(node('p','Ngày áp dụng chưa thống nhất giữa trang công bố và PDF. Không tự động phê duyệt.','import-result'));
   for(const p of d.pages){
    if(!Number.isFinite(p.width)||!Number.isFinite(p.height)||p.width<=0||p.height<=0||p.width>3000||p.height>3000||!Array.isArray(p.fragments)||p.fragments.length>6000)throw Error('Tọa độ trang không hợp lệ.');
    const title=node('h3','Trang '+p.page+' · '+p.fragments.length+' mảnh văn bản');
    const sc=node('div','','pdf-scroll');const canvas=node('canvas');const scale=Math.min(2,1800/p.width,2200/p.height);canvas.width=Math.ceil(p.width*scale);canvas.height=Math.ceil(p.height*scale);canvas.setAttribute('aria-label','Vị trí văn bản PDF trang '+p.page);const ctx=canvas.getContext('2d');if(!ctx)throw Error('Thiết bị không hỗ trợ dựng tọa độ.');
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(scale,scale);ctx.fillStyle='#252131';ctx.textBaseline='alphabetic';
    for(const f of p.fragments){if(typeof f.text!=='string'||![f.x,f.y,f.endX,f.endY,f.height,f.angle].every(Number.isFinite))throw Error('Mảnh văn bản không hợp lệ.');ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.angle);ctx.font=Math.max(1,f.height)+'px sans-serif';const w=Math.hypot(f.endX-f.x,f.endY-f.y);if(w>0)ctx.fillText(f.text,0,0,w);else ctx.fillText(f.text,0,0);ctx.restore();}
    sc.append(canvas);output.append(title,sc);
    const details=node('details'),summary=node('summary','Xem vị trí từng dòng và ô (đơn vị pt)'),pre=node('pre');
    pre.textContent=p.rows.map(r=>'Y='+r.y+' | '+r.cells.map(c=>'X='+c.x+': '+c.text).join('  |  ')).join('\n');details.append(summary,pre);output.append(details);
    if(owner&&doc.status==='pending')addCellReview(output,doc,p);
   }
   notice('Đã đọc tọa độ nguồn thật, không gửi AI. Chưa duyệt bảng.');
  }catch(e){output.replaceChildren(node('p',e instanceof Error?e.message:'Không đọc được cấu trúc PDF.','import-result'));}finally{b.disabled=false;}
 }));a.append(b,output);
}

function addCellReview(output,doc,page){
 const panel=node('details'),summary=node('summary','Ghi nhận một ô lãi suất · Trang '+page.page);panel.append(summary,node('p','Chọn đúng mảnh số, tiêu đề dòng, tiêu đề cột và điều kiện trên cùng trang; có thể chọn nhiều mảnh nhãn. Chỉ ghi nhận bằng chứng, không phê duyệt.','hint'));
 const field=(label,multi,filter)=>{const wrap=node('label',label),pick=node('select');pick.multiple=multi;pick.size=multi?4:1;pick.setAttribute('aria-label',label);if(!multi){const blank=node('option','Chọn giá trị');blank.value='';pick.append(blank);}page.fragments.forEach((f,i)=>{if(!filter(f))return;const o=node('option',f.text+' · X '+f.x+' / Y '+f.y);o.value=String(i);pick.append(o);});wrap.append(pick);panel.append(wrap);return pick;};
 const value=field('Ô số liệu (%/năm)',false,f=>/^\d{1,2}(?:[.,]\d{1,4})?\s*%?$/.test(f.text.trim())),row=field('Tiêu đề dòng',true,()=>true),column=field('Tiêu đề cột / sản phẩm',true,()=>true),conditions=field('Điều kiện / chú thích và phạm vi',true,()=>true);
 const result=node('p','','import-result');result.setAttribute('role','status');
 const read=()=>({value:value.value===''?-1:Number(value.value),row:[...row.selectedOptions].map(o=>Number(o.value)),column:[...column.selectedOptions].map(o=>Number(o.value)),conditions:[...conditions.selectedOptions].map(o=>Number(o.value))});
 const save=btn('Lưu bằng chứng ô chờ xác minh',()=>run(async()=>{
  const selection=read(),e=cellEvidence(page,selection);if(!e){result.textContent='Chọn một ô số, tiêu đề dòng/cột và điều kiện không trùng nhau.';return;}
  if(!confirm('Xác nhận đã đối chiếu đúng mảnh văn bản trên PDF gốc? Chỉ lưu bằng chứng chờ xác minh hiệu lực.'))return;
  save.disabled=true;result.textContent='Đang kiểm tra lại mã băm và lưu...';
  try{const r=await api('doc_cell_save',{id:doc.id,original_sha:doc.original_sha,page:page.page,selection,confirm:true});if(r.review_state!=='pending_source'||!r.id)throw Error('Chưa xác nhận được bản ghi.');result.textContent=(r.reused?'Bằng chứng đã tồn tại':'Đã lưu bằng chứng')+' · Chờ xác minh nguồn, chưa dùng để tư vấn.';}catch(err){result.textContent=err instanceof Error?err.message:'Không lưu được.';}finally{save.disabled=false;}
 }));
 const list=node('div');const load=btn('Xem bằng chứng đã lưu',()=>run(async()=>{list.replaceChildren(node('p','Đang tải...'));try{const r=await api('doc_cell_list',{id:doc.id});list.replaceChildren();const rows=(r.rows||[]).filter(x=>x.page_no===page.page);if(!rows.length)list.append(node('p','Chưa có bằng chứng trên trang này.'));for(const x of rows){const e=x.evidence,a=record(e.value.text,'Chờ xác minh hiệu lực nguồn · Trang '+x.page_no);a.append(node('p','Dòng: '+e.row.map(f=>f.text).join(' / ')),node('p','Cột: '+e.column.map(f=>f.text).join(' / ')),node('p','Điều kiện: '+e.conditions.map(f=>f.text).join(' / ')));list.append(a);}}catch(err){list.replaceChildren(node('p',err instanceof Error?err.message:'Không đọc được bằng chứng.'));}}));
 panel.append(save,result,load,list);output.append(panel);
}

function clearBatchRows(){batchRows.clear();$('batch-members').replaceChildren();}
$('batch-members-load').addEventListener('click',()=>run(async()=>{
 clearBatchRows();const res=await api('rbo_members');
 for(const m of res.rows||[]){
  const item=record(m.display_name||'Tài khoản đã xác thực',m.role);
  const existing=state?.roster?.find(r=>r.member_user_id===m.id);
  const toggle=node('input');toggle.type='checkbox';toggle.checked=!!existing;
  const label=node('label','Chọn tài khoản này làm RBO','check');label.prepend(toggle);
  const code=node('input');code.placeholder='Mã RBO thực tế';code.maxLength=20;code.value=existing?.staff_code||'';code.setAttribute('aria-label','Mã RBO');
  const specs=node('select');specs.multiple=true;specs.size=4;specs.setAttribute('aria-label','Chuyên môn');
  for(const p of PRODUCTS){const o=node('option',productNames[p]);o.value=p;o.selected=!!existing?.specialty?.includes(p);specs.append(o);}
  const cap=node('input');cap.type='number';cap.min=1;cap.max=50;cap.value=existing?.capacity||10;cap.setAttribute('aria-label','Sức chứa công việc');
  const ready=node('input');ready.type='checkbox';ready.checked=existing?.available??true;const l=node('label','Đang sẵn sàng','check');l.prepend(ready);
  item.append(label,code,specs,cap,l);$('batch-members').append(item);
  batchRows.set(m.id,{toggle,code,specs,cap,ready});
 }
 notice('Đã tải tài khoản thật. Không tự chọn nhân viên mới.');
}));
$('batch-roster-save').addEventListener('click',()=>run(async()=>{
 const rows=[...batchRows.entries()].filter(([,v])=>v.toggle.checked).map(([member_user_id,v])=>({member_user_id,staff_code:v.code.value.trim().toUpperCase(),specialty:[...v.specs.selectedOptions].map(o=>o.value),capacity:Number(v.cap.value),available:v.ready.checked}));
 if(!rows.length||rows.some(r=>!r.staff_code||!r.specialty.length))throw Error('Chọn tài khoản thật, mã RBO và chuyên môn.');
 if(!confirm('Lưu '+rows.length+' cấu hình RBO đã chọn trên Preview? Không thay đổi quyền Fanpage hoặc phân công hồ sơ gốc.'))return;
 const r=await api('roster_batch',{rows,confirm:true});clearBatchRows();await refresh();notice('Đã lưu '+r.saved+' cấu hình RBO. Nhân viên có thể mở hàng đợi riêng.');
}));
$('batch-prepare').addEventListener('click',()=>run(async()=>{
 const out=$('batch-prep-results');out.replaceChildren();
 if(!owner)throw Error('Chỉ Owner.');
 if(!confirm('Xác minh danh mục nguồn công khai và tạo các đề xuất còn thiếu. Đồng thời lưu bản PDF chính thức đã nhập nếu mã băm khớp. Không tự phê duyệt, không gọi Groq, không gửi khách?'))return;
 const k=await readKnowledge('list');
 for(const source of k.sources||[]){
  const active=k.rows?.find(x=>x.source_url===source.url&&x.question===source.question&&x.draft_eligible===true);if(active){out.append(node('p',source.question+' · Đã có kiến thức đủ điều kiện; không tạo trùng.'));continue;}
  const line=node('p',source.question+' · Đang kiểm tra…');out.append(line);
  try{const r=await readKnowledge('propose',{source:source.id});if(r.sent!==false||!r.id)throw Error('Chưa xác nhận được kết quả');line.textContent=source.question+' · '+(r.unchanged?'Đã có phiên bản phù hợp':'Đã tạo đề xuất chờ duyệt');}catch(e){line.textContent=source.question+' · Chưa đủ điều kiện: '+(e instanceof Error?e.message:'Lỗi');}
 }
 const pdf=state?.docs?.filter(x=>x.name===officialName&&x.status==='pending').sort((a,b)=>b.valid_until.localeCompare(a.valid_until))[0];if(pdf&&!pdf.original_archived){const line=node('p','PDF · Đang lưu byte gốc…');out.append(line);try{const r=await api('doc_archive',{id:pdf.id,confirm:true});line.textContent=r.archived&&r.original_sha===pdf.original_sha?'PDF · Đã lưu bản gốc khớp SHA-256':'PDF · Chưa xác nhận bản gốc';}catch(e){line.textContent='PDF · '+(e instanceof Error?e.message:'Chưa lưu được bản gốc');}}
 await refresh();notice('Đã xử lý danh mục nguồn. Mở kho tri thức để đối chiếu các đề xuất. Không tự phê duyệt.');
}));

renderEnvironment();
