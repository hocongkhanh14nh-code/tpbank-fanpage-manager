import {allowedOrigin,isProduction,endpoint,renderEnvironment,getSession,requireSession,clearSession,login,request,isLab} from './knowledge-context.mjs';
import {groups,productGroup,reviewState,matches,counts,stateLabels,visibleBatch,groupSources,expirySummary} from './knowledge-library.mjs';
import {CONFIG} from '../config.js';
import {snapshotKey,buildResearchQueue,safeJournalEntry,canRefresh} from './knowledge-operations.mjs';
const el=id=>document.getElementById(id);
function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
async function api(body,kind='fanpage-care-v1-knowledge'){if(!allowedOrigin(location.origin))throw Error('Môi trường không được hỗ trợ.');
if(navigator.onLine===false)throw Error('Đang ngoại tuyến. Kết nối lại trước khi thao tác.');
const s=requireSession();
const r=await request(CONFIG.supabaseUrl+'/functions/v1/'+endpoint(kind.replace(/^fanpage-care-v1-/,'')),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(30000)});
if(getSession()?.access_token!==s.access_token)throw Error('Phiên đã thay đổi. Hãy đăng nhập lại.');
if(r.status===401){clearSession();showSession();}const d=await r.json();
if(r.ok&&getSession()?.access_token!==s.access_token)throw Error('Phiên đã thay đổi. Hãy đăng nhập lại.');if(!r.ok){const e=Error(d.error||'HTTP '+r.status);e.code=d.code;e.issues=d.issues;throw e;}const event=safeJournalEntry(body.action,body,d);if(event){journal.unshift(event);journal=journal.slice(0,100);renderJournal();}return d;}
function renderDraft(result,d,r){
 if(d.sent!==false||d.review_required!==true||typeof d.draft!=='string'||d.source?.id!==r.id||Number(d.source?.version)!==Number(r.version)||!['ai_exact_source','approved_source_fallback'].includes(d.quality))throw Error('Không xác nhận được nguồn hoặc kiểm duyệt bản nháp.');
 const type=d.local_only===true?'Bản nháp dự phòng nguyên văn, không sử dụng mô hình':d.quality==='approved_source_fallback'?'AI chưa bảo toàn toàn bộ nội dung; dùng nguyên văn kiến thức đã duyệt':'Bản nháp Groq giữ nguyên nội dung đã duyệt';
 result.textContent=type+': '+d.draft+' · Nguồn: phiên bản '+d.source.version+' · Chờ duyệt · Chưa gửi · '+(d.cached?'Không gọi thêm AI, không giữ chỗ mới':'Giữ chỗ '+Number(d.reserved_vnd).toLocaleString('vi-VN')+' đ')+'.';
}
let busy=false,lastKey=null,journal=[];let refreshTimer=null;
function renderJournal(){const root=el('hub-journal');root.replaceChildren();if(!journal.length)root.append(node('p','Chưa có thao tác xác nhận trong phiên.'));for(const e of journal){root.append(node('p',new Date(e.time).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' · '+e.action+' · '+e.count+' mục'));}}
const researchLabels={awaiting_review:'Chờ duyệt',knowledge_gap:'Thiếu tri thức đủ điều kiện',review_due:'Sắp tới hạn rà soát',covered:'Đã có tri thức đủ điều kiện'};
function renderResearch(sources,rows){const root=el('hub-research');root.replaceChildren();const items=buildResearchQueue(sources,rows);for(const r of items.sort((a,b)=>Number(a.reason==='covered')-Number(b.reason==='covered')))root.append(node('p',r.question+' · '+researchLabels[r.reason]));if(!items.length)root.append(node('p','Chưa có nguồn để rà soát.'));}
function syncStatus(text){el('hub-sync-status').textContent=text;}
function stopRefresh(){if(refreshTimer!==null){clearInterval(refreshTimer);refreshTimer=null;}}
function editingReview(){return batchItems.some(x=>x.select.checked)||!!document.querySelector('#rows details[open]')||['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName);}
function configureRefresh(){stopRefresh();if(!getSession()||!el('hub-sync').checked)return;syncStatus('Tự làm mới 60 giây · chỉ khi không thao tác.');refreshTimer=setInterval(()=>{if(!getSession()){showSession();return;}if(canRefresh({signed:true,online:navigator.onLine!==false,visible:document.visibilityState==='visible',busy,editing:editingReview()}))void load(undefined,undefined,true);},60000);}
el('hub-sync').addEventListener('change',()=>{configureRefresh();if(!el('hub-sync').checked)syncStatus('Tự làm mới đã tắt.');});
el('hub-research-run').hidden=!isLab;el('hub-research-run').addEventListener('click',async()=>{if(!isLab||busy||!getSession())return;busy=true;showSession();const out=el('hub-research-result');try{const d=await api({action:'research_scan'});if(d.sent!==false||d.external_calls!==0||d.review_required!==true)throw Error('Kết quả mô phỏng không hợp lệ.');out.textContent='Đã rà soát mô phỏng: '+d.count+' đề xuất mới, không tự duyệt.';}catch(e){out.textContent=errorText(e);}finally{busy=false;showSession();}if(getSession())await load();});
let batchItems=[];const reviewNotes=new Map();let libraryCards=[],groupSections=new Map(),libraryRows=[],hubTab='library';let savedFilter={query:'',state:'all',group:'all',history:false};
function setHubTab(tab){if(!['library','review','sources','tools'].includes(tab)||tab===hubTab)return;if(busy)return;const old=hubTab;if(old==='library')savedFilter={query:el('library-search').value,state:el('library-state').value,group:el('library-group').value,history:el('library-history').checked};hubTab=tab;for(const b of document.querySelectorAll('[data-hub-tab]'))b.setAttribute('aria-pressed',String(b.dataset.hubTab===tab));el('hub-library').hidden=!['library','review'].includes(tab);el('hub-sources').hidden=tab!=='sources';el('hub-tools').hidden=tab!=='tools';if(tab==='review'){el('library-state').value='pending';el('library-history').checked=false;el('library-search').value='';el('library-group').value='all';}else if(tab==='library'){el('library-state').value=savedFilter.state;el('library-history').checked=savedFilter.history;el('library-search').value=savedFilter.query;el('library-group').value=savedFilter.group;}el('hub-title').textContent=tab==='review'?'Hàng chờ phê duyệt':'Thư viện kiến thức';el('library-state').disabled=tab==='review';el('library-history').disabled=tab==='review';for(const b of document.querySelectorAll('[data-library-state]'))b.disabled=tab==='review';for(const x of batchItems)x.select.checked=false;updateLibrary();window.scrollTo(0,0);}
for(const b of document.querySelectorAll('[data-hub-tab]'))b.addEventListener('click',()=>setHubTab(b.dataset.hubTab));
function networkState(){el('hub-network').hidden=navigator.onLine!==false;}window.addEventListener('online',networkState);window.addEventListener('offline',networkState);networkState();
function updateLibrary(){const opts={query:el('library-search').value,state:el('library-state').value,category:el('library-group').value,history:el('library-history').checked};let n=0;for(const card of libraryCards){card.box.hidden=!matches(card.r,card.group,opts);if(!card.box.hidden)n++;}for(const section of groupSections.values())section.hidden=Array.from(section.querySelectorAll('.kb-card')).every(c=>c.hidden);el('library-empty').hidden=n>0;el('visible-count').textContent=n+' mục hiển thị';const c=counts(libraryRows);for(const k of ['all','ready','pending','held','closed'])el('count-'+k).textContent=c[k];el('history-count').textContent=c.history;for(const x of batchItems){const visible=hubTab==='review'&&!x.box.hidden;x.check.hidden=!visible;if(!visible)x.select.checked=false;}const visible=hubTab==='review'?visibleBatch(batchItems):[];el('batch-review').hidden=visible.length===0;el('selected-count').textContent=visible.filter(x=>x.select.checked).length+' mục đã chọn / '+visible.length+' đang hiển thị';el('hub-pending').textContent=c.pending;el('hub-coverage').textContent=c.all?Math.round(c.ready/c.all*100)+'%':'—';el('hub-progress').max=Math.max(c.all,1);el('hub-progress').value=c.ready;el('hub-expiring').textContent=expirySummary(libraryRows)+' · Cập nhật khi tải dữ liệu';for(const b of document.querySelectorAll('[data-library-state]'))b.setAttribute('aria-pressed',String(b.dataset.libraryState===opts.state));}
function resetLibrary(){libraryCards=[];groupSections=new Map();libraryRows=[];el('library-search').value='';el('library-state').value=hubTab==='review'?'pending':'all';el('library-group').value='all';el('library-history').checked=false;updateLibrary();}
for(const id of ['library-search','library-state','library-group','library-history'])el(id).addEventListener(id==='library-search'?'input':'change',updateLibrary);
el('library-reset').addEventListener('click',resetFilters);
function resetFilters(){el('library-search').value='';el('library-state').value=hubTab==='review'?'pending':'all';el('library-group').value='all';el('library-history').checked=false;updateLibrary();}
for(const b of document.querySelectorAll('[data-library-state]'))b.addEventListener('click',()=>{el('library-state').value=b.dataset.libraryState;el('library-history').checked=false;updateLibrary();});
const errorText=e=>e instanceof Error?e.message:'Chưa xác nhận kết quả. Tải lại dữ liệu trước khi thử lại.';
function reviewLock(on){for(const b of document.querySelectorAll('#rows button,#sources button,#batch-review button')){if(on){b.dataset.wasDisabled=b.disabled?'1':'0';b.disabled=true;}else if(b.dataset.wasDisabled!==undefined){b.disabled=b.dataset.wasDisabled==='1';delete b.dataset.wasDisabled;}}}
function reviewDates(d){const now=new Date();const vn=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'});const iso=value=>{const parts=Object.fromEntries(vn.formatToParts(value).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day;};d.min=iso(now);d.max=iso(new Date(now.getTime()+29*86400000));}
async function load(propose,review,automatic=false){if(busy)return;if(!getSession()){showSession();return;}busy=true;el('load').disabled=true;if(!automatic)el('notice').textContent='Đang xử lý...';
try{if(review)await api(review);if(propose)await api({action:'propose',source:propose});const d=await api({action:'list'});if(!Array.isArray(d.sources)||!Array.isArray(d.rows))throw Error('Phản hồi thư viện không hợp lệ.');const sourceList=d.sources;if(automatic&&(!el('hub-sync').checked||editingReview()||document.visibilityState!=='visible'))return;const key=snapshotKey(d.rows,d.sources);if(automatic&&key===lastKey){syncStatus('Đã đối chiếu · không có thay đổi.');return;}lastKey=key;renderResearch(d.sources,d.rows);syncStatus('Dữ liệu tải lúc '+new Date().toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+(automatic?' · tự làm mới':''));
batchItems=[];libraryCards=[];groupSections=new Map();libraryRows=d.rows;el('sources').replaceChildren();el('rows').replaceChildren();el('batch-review').hidden=true;el('pending-summary').textContent='';
const sourceGroups=groupSources(d.sources);el('source-summary').textContent=sourceGroups.length+' chủ đề nguồn · '+d.sources.length+' bản ghi nguồn máy chủ';for(const g of sourceGroups){const outer=node('details','');outer.className='hub-source-group';outer.append(node('summary',g.question+' · '+g.sources.length+' nguồn'));for(const s of g.sources){const section=node('div','');section.className='source-item';if(g.sources.length>1)section.append(node('p','Mã nguồn: '+s.id));const a=node('a','Xem nguồn chính thức');if(/^https:\/\/(?:www\.)?tpb\.vn\//.test(s.url)){a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';section.append(a);const b=node('button','Xác minh và tạo đề xuất chờ duyệt');b.type='button';b.addEventListener('click',()=>load(s.id));section.append(b);}else section.append(node('p','Nguồn không thuộc tên miền đã cho phép; cần rà soát.'));outer.append(section);}el('sources').append(outer);}
for(const [id,label] of groups){const sec=node('div','');sec.className='kb-group';sec.append(node('h2',label));groupSections.set(id,sec);el('rows').append(sec);}
for(const r of d.rows){const group=productGroup(r,sourceList),state=reviewState(r),box=node('section','');box.className='kb-card';box.dataset.state=state;const badge=node('span',stateLabels[state]||'Cần rà soát');badge.className='kb-badge';const meta=node('p','Phiên bản '+r.version+(r.valid_until?' · '+(r.status==='approved'?'Hiệu lực đến ':'Rà soát trước ')+new Date(r.valid_until).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):''));meta.className='kb-meta';const answer=node('p',r.answer);answer.className='kb-answer';box.append(badge,node('h3',r.question),meta);const details=node('details','');details.className='kb-details';details.append(node('summary','Nội dung, nguồn và phiên bản'),answer,node('p','Trạng thái lưu trữ: '+r.status+(r.creation_origin==='system_research'?' · Hệ thống chuẩn bị':'')),node('p','SHA-256: '+r.source_hash));box.append(details);const link=node('a','Đối chiếu nguồn TPBank');if(/^https:\/\/(?:www\.)?tpb\.vn\//.test(r.source_url)){link.href=r.source_url;link.target='_blank';link.rel='noopener noreferrer';details.append(link);const view=node('a','Xem nguồn TPBank');view.href=r.source_url;view.target='_blank';view.rel='noopener noreferrer';view.className='source-link';box.append(view);}
if(r.status==='pending'||r.status==='approved'){
 const reviewOut=node('p',reviewNotes.get(r.id)||'');reviewOut.setAttribute('role','status');reviewOut.className='review-result';box.append(reviewOut);
 const reviewActions=node('details','');reviewActions.className='hub-actions';reviewActions.append(node('summary',r.status==='pending'?'Xem xét phiên bản':'Quản lý trạng thái'));box.append(reviewActions);
 const reviewBtn=(action,label)=>{const b=node('button',label);b.type='button';b.className=action==='approve'?'':'hub-danger';b.addEventListener('click',async()=>{
  if(busy){reviewOut.textContent='Đang xử lý yêu cầu khác.';return;}
  const payload={action,id:r.id,hash:r.source_hash,confirm:true};
  if(action==='approve'){const d=box.querySelector('input[type=date]');if(!d?.value||!d.checkValidity()){reviewOut.textContent='Chọn ngày hết hiệu lực hợp lệ trong 30 ngày tới.';return;}payload.validUntil=d.value+'T23:59:59+07:00';}
  if(!window.confirm(action==='approve'?'Xác nhận đã đọc nguồn, đối chiếu nội dung, phạm vi công bố và điều kiện áp dụng?':'Xác nhận thay đổi trạng thái phiên bản này?'))return;
  busy=true;reviewLock(true);showSession();reviewOut.textContent='Đang xác minh và lưu quyết định…';let saved=false;
  try{const v=await api(payload);if(v.success!==true||v.sent!==false)throw Error('Chưa xác nhận kết quả lưu.');saved=true;reviewNotes.set(r.id,action==='approve'?'Đã phê duyệt thành công.':action==='reject'?'Đã từ chối.':'Đã thu hồi.');reviewOut.textContent=reviewNotes.get(r.id);}
  catch(e){reviewOut.textContent=errorText(e);}
  finally{busy=false;reviewLock(false);showSession();}
  if(saved){await load();el('batch-result').textContent=reviewNotes.get(r.id)||'Đã lưu quyết định.';}
 });reviewActions.append(b);};
 if(r.status==='pending'){if(r.is_latest===false)box.append(node('p','Đã có phiên bản mới hơn; không thể phê duyệt bản này.'));if(r.is_latest!==false&&['faq','product','service'].includes(r.category)){const select=document.createElement('input');select.type='checkbox';select.setAttribute('aria-label','Đã đối chiếu '+r.question);const check=node('label',' Đã đọc nguồn và chọn duyệt cùng đợt');check.className='confirm-line';check.prepend(select);select.addEventListener('change',updateLibrary);box.insertBefore(check,reviewActions);batchItems.push({select,check,box,id:r.id,hash:r.source_hash,question:r.question,source:sourceList.find(s=>s.url===r.source_url&&s.question===r.question)?.id});el('batch-review').hidden=false;const l=node('label','Ngày hết hiệu lực (tối đa 30 ngày)');const d=document.createElement('input');d.type='date';reviewDates(d);d.setAttribute('aria-label','Ngày hết hiệu lực');l.append(d);reviewActions.append(l);reviewBtn('approve','Phê duyệt phiên bản');}reviewBtn('reject','Từ chối');}else reviewBtn('revoke','Thu hồi kiến thức');}
if(r.status==='approved'&&['faq','product','service'].includes(r.category)){
 const draftActions=node('details','');draftActions.className='hub-actions';draftActions.append(node('summary','Bản nháp tư vấn và đánh giá'));box.append(draftActions);
 const b=node('button',isLab?'Mô phỏng tạo bản nháp tư vấn':'Tạo bản nháp tư vấn bằng Groq');b.type='button';b.disabled=r.draft_eligible!==true;
 const result=node('p',r.draft_eligible===true?'Chỉ dùng nội dung công khai đã duyệt. Không gửi khách hàng.':'Chưa xác nhận đủ điều kiện sử dụng từ máy chủ. Tải lại kho tri thức để kiểm tra.');result.setAttribute('role','status');
 b.addEventListener('click',async()=>{
 if(busy)return;busy=true;b.disabled=true;
 try{const p=await api({action:'readiness'},'fanpage-care-v1-provider');
 if(!p.provider_approved||!p.external_data_authorized||!p.free_ready||p.connection!=='connected'||!p.model_available){const local=await api({action:'local_draft',id:r.id,hash:r.source_hash},'fanpage-care-v1-provider');renderDraft(result,local,r);result.textContent='Dự phòng nội bộ (Groq chưa đủ điều kiện): '+result.textContent;return;}
 if(!window.confirm('Tạo bản nháp từ kiến thức công khai đã duyệt, có giữ chỗ ngân sách? Không gửi tin.'))return;
 result.textContent='Đang tạo bản nháp...';
 const d=await api({action:'draft',id:r.id,hash:r.source_hash,confirm:true},'fanpage-care-v1-provider');
 if(d.sent!==false||d.review_required!==true||typeof d.draft!=='string'||d.source?.id!==r.id||Number(d.source?.version)!==Number(r.version))throw Error('Không xác nhận được nguồn bản nháp.');
 renderDraft(result,d,r);
 }catch(e){result.textContent=e instanceof Error?e.message:'Không tạo được bản nháp.';}finally{busy=false;b.disabled=r.draft_eligible!==true;showSession();}
 });
 const local=node('button','Bản nháp nguyên văn · không gọi AI');local.type='button';local.disabled=r.draft_eligible!==true;local.addEventListener('click',async()=>{if(busy)return;busy=true;local.disabled=true;try{const d=await api({action:'local_draft',id:r.id,hash:r.source_hash},'fanpage-care-v1-provider');renderDraft(result,d,r);}catch(e){result.textContent=e instanceof Error?e.message:'Không đủ điều kiện dự phòng.';}finally{busy=false;local.disabled=r.draft_eligible!==true;showSession();}});local.className='hub-secondary';draftActions.append(local);
 const history=node('button','Xem bản nháp đã lưu (không gọi AI)');history.type='button';history.disabled=r.draft_eligible!==true;
 history.addEventListener('click',async()=>{if(busy)return;busy=true;history.disabled=true;try{const d=await api({action:'draft_history',id:r.id,hash:r.source_hash},'fanpage-care-v1-provider');if(!d.found){result.textContent='Chưa có bản nháp còn đủ điều kiện.';return;}renderDraft(result,d,r);}catch(e){result.textContent=e instanceof Error?e.message:'Không đọc được bản nháp.';}finally{busy=false;history.disabled=r.draft_eligible!==true;showSession();}});
 const feedback=node('select','');feedback.setAttribute('aria-label','Đánh giá kiến thức');for(const [value,label] of [['','Chọn nhận xét'],['correct','Đúng theo nguồn'],['missing_condition','Thiếu điều kiện'],['wrong_product','Không đúng sản phẩm'],['outdated_source','Nguồn cần cập nhật'],['unclear','Chưa rõ ràng'],['needs_human_review','Cần người có thẩm quyền rà soát']]){const opt=node('option',label);opt.value=value;feedback.append(opt);}
 const fb=node('button','Gửi đánh giá nghiệp vụ');fb.type='button';const status=node('p','Không nhập nội dung khách hàng.');status.setAttribute('role','status');fb.addEventListener('click',async()=>{if(busy||!feedback.value)return;busy=true;fb.disabled=true;try{const d=await api({action:'feedback',id:r.id,hash:r.source_hash,reason:feedback.value,confirm:true});if(d.saved!==true||d.sent!==false||d.external_calls!==0)throw Error('Chưa xác nhận lưu phản hồi.');status.textContent=d.reused?'Đánh giá này đã được lưu hôm nay.':'Đã ghi nhận đánh giá; phản hồi lỗi được chuyển sang đề xuất rà soát.';}catch(e){status.textContent=e instanceof Error?e.message:'Chưa lưu được.';}finally{busy=false;fb.disabled=false;showSession();}});
 history.className='hub-secondary';fb.className='hub-secondary';if(!isProduction())draftActions.append(b);draftActions.append(history,result,feedback,fb,status);
}
groupSections.get(group).append(box);libraryCards.push({r,group,box});}
updateLibrary();
el('pending-summary').textContent=batchItems.length+' phiên bản mới nhất đang chờ duyệt. Bản cũ không được phê duyệt.';reviewDates(el('batch-until'));
el('notice').textContent=propose?'Đã xử lý đề xuất. Không tự động duyệt.':isLab?'Đã đọc dữ liệu giả lập (không kết nối backend).':'Đã đọc dữ liệu thực tế.';
}catch(e){if(automatic)syncStatus('Chưa làm mới được. Dữ liệu có thể đã cũ.');else el('notice').textContent=e instanceof Error?e.message:'Không đọc được dữ liệu.';}finally{busy=false;showSession();}}
el('load').addEventListener('click',()=>load());
el('select-pending').addEventListener('click',()=>{if(busy)return;const visible=visibleBatch(batchItems);if(!visible.length||visible.length>8){el('batch-result').textContent='Lọc còn 1–8 phiên bản trước khi chọn.';return;}if(!confirm('Xác nhận đã đọc và đối chiếu '+visible.length+' mục đang hiển thị?'))return;for(const x of batchItems)x.select.checked=visible.includes(x);updateLibrary();el('batch-result').textContent='Đã chọn '+visible.length+' mục đang hiển thị. Kiểm tra lại trước khi duyệt.';});
el('refresh-pending').addEventListener('click',async()=>{
 if(busy)return;const items=visibleBatch(batchItems),out=el('batch-result');
 if(!isProduction()){out.textContent='Làm mới từng nguồn bằng nút tạo đề xuất trên Preview.';return;}
 if(!items.length||items.length>8){out.textContent='Không có nhóm phiên bản phù hợp để làm mới.';return;}
 busy=true;reviewLock(true);showSession();out.textContent='Đang kiểm tra nguồn chính thức cho '+items.length+' phiên bản…';const results=[];
 try{for(const item of items){if(!item.source){results.push(item.question+' · Chưa xác định nguồn.');continue;}
  try{const d=await api({action:'propose',source:item.source,id:item.id,hash:item.hash});if(d.sent!==false||!d.id)throw Error('Chưa xác nhận được phiên bản.');results.push(item.question+' · '+(d.unchanged?'Nguồn không đổi':'Có phiên bản mới chờ duyệt'));}
  catch(e){results.push(item.question+' · '+errorText(e));}
  out.textContent='Đã kiểm tra '+results.length+'/'+items.length+' nguồn…';
  if(!getSession())break;
 }}finally{busy=false;reviewLock(false);showSession();}
 if(!getSession())return;
 await load();out.replaceChildren(node('p','Đã kiểm tra nguồn. Không tự phê duyệt; hãy đối chiếu các phiên bản mới.'));for(const x of results)out.append(node('p',x));
});
el('batch-approve').addEventListener('click',async()=>{
 if(busy)return;const selected=visibleBatch(batchItems).filter(x=>x.select.checked),items=selected.map(({id,hash})=>({id,hash})),until=el('batch-until').value,out=el('batch-result');
 if(!items.length||items.length>8||!until||!el('batch-until').checkValidity()){out.textContent='Chọn các nguồn đã đối chiếu và ngày rà soát hợp lệ.';return;}
 if(!confirm('Xác nhận đã đối chiếu từng nguồn, nội dung, điều kiện và quyền công bố của '+items.length+' phiên bản?\n'+selected.map(x=>x.question).join('\n')+'\nChỉ duyệt kiến thức công khai, không gửi khách.'))return;
 busy=true;reviewLock(true);showSession();out.textContent='Đang xác minh '+items.length+' nguồn và lưu quyết định…';let saved=0;
 try{const d=await api({action:'batch_approve',items,validUntil:until+'T23:59:59+07:00',confirm:true});if(d.sent!==false||d.count!==items.length)throw Error('Không xác nhận được kết quả cả đợt.');saved=d.count;out.textContent='Đã duyệt '+saved+' phiên bản, không gửi khách.';}
 catch(e){out.replaceChildren(node('p',errorText(e)));if(Array.isArray(e.issues))for(const x of e.issues){const item=selected.find(s=>s.id===x.id);out.append(node('p',(item?.question||'Phiên bản')+' · '+(x.code==='SOURCE_CHANGED'?'Nguồn đã thay đổi':'Chưa xác minh được nguồn')));}}
 finally{busy=false;reviewLock(false);showSession();}
 if(saved)await load();
});

el('retrieve').addEventListener('click',async()=>{if(busy)return;busy=true;const b=el('retrieve');b.disabled=true;showSession();el('results').textContent='Đang tra cứu...';try{const d=await api({action:'retrieve',query:el('retrieve-query').value});el('results').replaceChildren();if(!d.rows?.length)el('results').append(node('p','Chưa có tri thức đã duyệt và còn hiệu lực.'));for(const r of d.rows||[]){const p=node('p',r.question+' — '+r.answer+' · Phiên bản '+r.version);el('results').append(p);}}catch(e){el('results').textContent=e instanceof Error?e.message:'Không tra cứu được.';}finally{busy=false;showSession();}});

function showSession(){
 const signed=!!getSession();
 el('hub-sync-control').hidden=!signed;el('hub-research-run').disabled=!signed||busy;el('login-panel').hidden=signed;el('logout').hidden=!signed;el('library-workspace').hidden=!signed;
 for(const b of document.querySelectorAll('[data-hub-tab]'))b.disabled=busy;el('load').disabled=!signed||busy;el('retrieve').disabled=!signed||busy;el('route-run').disabled=!signed||busy;
 if(!signed){stopRefresh();el('hub-sync').checked=false;lastKey=null;journal=[];renderJournal();el('hub-research').replaceChildren();el('hub-research-result').textContent='';syncStatus('');reviewNotes.clear();batchItems=[];el('pending-summary').textContent='';el('batch-review').hidden=true;el('batch-result').textContent='';el('sources').replaceChildren();el('source-summary').textContent='';savedFilter={query:'',state:'all',group:'all',history:false};el('rows').textContent='Chưa đăng nhập.';resetLibrary();el('results').textContent='Chưa tra cứu.';el('route-result').textContent='Chưa kiểm thử.';el('notice').textContent=isLab?'Bắt đầu lại mô phỏng để tiếp tục.':'Đăng nhập trực tiếp tại đây để tiếp tục.';}
}
el('login').addEventListener('click',async()=>{
 const b=el('login');b.disabled=true;el('login-notice').textContent='Đang xác thực...';
 try{await login(el('email').value.trim(),el('password').value);el('password').value='';el('login-notice').textContent='';showSession();await load();}
 catch(e){el('password').value='';el('login-notice').textContent=e instanceof Error?e.message:'Đăng nhập thất bại.';}
 finally{b.disabled=false;}
});
el('logout').addEventListener('click',()=>{clearSession();showSession();});
window.addEventListener('pageshow',()=>{showSession();networkState();});
showSession();if(getSession())load();

const routeLabels={faq:'FAQ đã duyệt',review:'Cần kiểm duyệt / bổ sung tri thức',policy_review:'Bắt buộc kiểm duyệt chính sách',urgent:'Ưu tiên hỗ trợ khẩn cấp',handoff:'Chuyển hỗ trợ an toàn',lead_review:'Cần xác nhận đồng ý và chuyển RBO'};
const routeReasons={approved_exact_text:'Khớp chính xác với nguồn đã duyệt',ambiguous_sources:'Nhiều nguồn trùng khớp, chưa chọn câu trả lời',lexical_candidates_only:'Chỉ tìm thấy nguồn tương tự về từ khóa',bilingual_concept_candidates:'Gợi ý theo nhóm ý định Việt–Anh, cần người duyệt',knowledge_gap:'Chưa có nguồn đủ điều kiện',mandatory_human_review:'Chưa được tự trả lời thông tin chính sách nhạy cảm',official_support_handoff:'Không bán chéo; cần hướng dẫn kênh hỗ trợ chính thức',consent_and_rbo_review:'Chưa được chuyển khi chưa có sự đồng ý',privacy_or_personalized:'Không đưa dữ liệu nhạy cảm vào AI'};
el('route-run').addEventListener('click',async()=>{if(busy)return;busy=true;showSession();const out=el('route-result');out.textContent='Đang kiểm tra...';try{const d=await api({action:'route',query:el('route-query').value});if(d.sent!==false||d.external_calls!==0||d.review_required!==true)throw Error('Phản hồi định tuyến không hợp lệ.');out.textContent=(routeLabels[d.route]||'Cần kiểm duyệt')+' — '+(routeReasons[d.reason]||d.reason)+(d.answer?' · '+d.answer:'')+(d.source?' · Nguồn phiên bản '+d.source.version:'')+(d.candidates?.length?' · '+d.candidates.map(c=>c.question).join('; '):'')+' · Không gửi tin, không gọi AI.';}catch(e){out.textContent=e instanceof Error?e.message:'Không kiểm tra được.';}finally{busy=false;showSession();}});

renderEnvironment();renderJournal();
const backendEntry=el('hub-backend-link');if(backendEntry)backendEntry.hidden=!isProduction();

const ocrEntry=document.getElementById('ocr-entry');if(ocrEntry)ocrEntry.hidden=!isProduction();
