import {makeIntegratedKnowledgePanel} from "./customer-service-v1/integrated-knowledge-panel.mjs";
import {makeRboOwnerPanel} from "./customer-service-v1/rbo-owner-panel.mjs";
import {reviewAnalytics,fivePriorities} from "./agent-priority-review.mjs";
import {adaptMetricool} from "./metricool-aggregate-adapter.mjs";
import {evaluateConversationQuality,reviewReleaseEvidence} from "./agent-release-review.mjs";
import {CONFIG} from "./config.js";
import {editGroqReply} from "./flexible-reply-editor.mjs";
import {reviewReadiness,readinessWorklist} from "./agent-readiness-evidence.mjs";
const el=id=>document.getElementById(id),node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
let token=null,busy=false,epoch=0,budgetSnapshot=null;
const allowed=location.origin==="https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app";
async function api(payload){if(!allowed||!token)throw Error("Cần đăng nhập tại Preview 22.");const r=await fetch(CONFIG.supabaseUrl+"/functions/v1/fanpage-flex-advice-qa-v1",{method:"POST",headers:{apikey:CONFIG.publishableKey,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload),cache:"no-store",signal:AbortSignal.timeout(30000)});const d=await r.json();if(!r.ok)throw Error(d.error||"Yêu cầu bị chặn.");return d}
function reset(){epoch++;token=null;rboPanel.clear();knowledgePanel.clear();budgetSnapshot=null;el("budget").hidden=true;el("ops").hidden=true;el("ops-info").textContent="Chưa kiểm tra.";el("ops-tasks").replaceChildren();priorityRows.replaceChildren();readinessRows.replaceChildren();queueRun=null;queueResult.textContent="Chưa đọc hàng đợi.";analyticsInput.value="";analyticsResult.textContent="Chưa nhập.";qualityInput.value="";qualityResult.textContent="Chưa nhập.";el("budget-settle").disabled=true;el("rows").replaceChildren();el("signin").hidden=false;el("logout").hidden=true;el("status").textContent="Chưa đăng nhập."}
el("logout").onclick=reset;
el("login").onclick=async()=>{if(busy||!allowed)return;busy=true;const e=++epoch;el("login").disabled=true;try{const r=await fetch(CONFIG.supabaseUrl+"/auth/v1/token?grant_type=password",{method:"POST",headers:{apikey:CONFIG.publishableKey,"Content-Type":"application/json"},body:JSON.stringify({email:el("email").value.trim(),password:el("password").value}),cache:"no-store",signal:AbortSignal.timeout(15000)});const s=await r.json();if(!r.ok||typeof s.access_token!=="string")throw Error("Đăng nhập thất bại.");if(e!==epoch)return;token=s.access_token;const d=await api({action:"list"});if(e!==epoch)return;if(d.mode!=="flexible_preview_only"||d.sent!==false||!Array.isArray(d.rows))throw Error("Phản hồi không hợp lệ.");el("signin").hidden=true;el("logout").hidden=false;el("status").textContent="Skill Sửa AI V1.0 tự biên tập văn phong trong trình duyệt sau khi nhận bản nháp. Không gọi AI lần hai. Chọn nguồn chưa thử trong ngày. Groq Free dự kiến 0đ; 1.000đ tạm giữ, không phải phí. Không gửi tin.";el("budget").hidden=false;el("ops").hidden=false;el("rows").replaceChildren();for(const k of d.rows){const box=node("article","");box.append(node("h2",k.question),node("p",k.source),node("p","Phiên bản "+k.version));if(/^https:\/\/(?:www\.)?tpb\.vn\//i.test(k.url)){const a=node("a","Đối chiếu nguồn TPBank");a.href=k.url;a.target="_blank";a.rel="noopener noreferrer";box.append(a)}const b=node("button","Thử Groq + Sửa AI"),out=node("p","Chưa thử.");b.onclick=async()=>{if(busy||!token||!confirm("Thử một lần bằng Groq Free? Tạm giữ 1.000đ để đối soát, không phải phí, không gửi khách hàng?"))return;busy=true;b.disabled=true;const active=epoch;try{const x=await api({action:"draft",id:k.id,hash:k.hash,confirm:true});if(active!==epoch)return;if(x.sent!==false||x.semantic_verified!==false||x.review_required!==true||x.provider_response_verified!==true||x.cached!==false||x.source_version!==k.version||typeof x.draft!=="string"||x.approved_source!==k.source.trim())throw Error("Không đủ bằng chứng.");const edited=editGroqReply(x);if(!edited)throw Error("Không đủ điều kiện biên tập an toàn.");const serverStyle=Object.hasOwn(x,"style_review");if(serverStyle&&JSON.stringify(x.style_review)!==JSON.stringify(edited))throw Error("Kết quả biên tập máy chủ không khớp; tạm chặn.");out.textContent=(x.quality==="flexible_unverified_semantics"?"Groq diễn đạt linh hoạt – cần duyệt nghiệp vụ":x.quality==="ai_exact_source"?"Groq giữ nguyên văn":"Dự phòng nguyên văn – không đạt bản nháp linh hoạt")+"\n\n"+(serverStyle?"Máy chủ và trình duyệt đối chiếu khớp.":"Biên tập tại trình duyệt; máy chủ chưa xác nhận.")+"\nBản đề xuất sau Skill Sửa AI V1.0 ("+edited.changes+" chỉnh sửa văn phong; chưa duyệt):\n"+edited.edited+"\n\nBản Groq trước biên tập (hoặc nguồn dự phòng nếu bị chặn):\n"+edited.original+"\n\nNguồn đối chiếu nguyên văn:\n"+edited.approvedSource+"\n\nChưa gửi; tạm giữ "+x.reserved_vnd+"đ (không phải phí). Token: "+(x.usage?x.usage.input_tokens+" vào / "+x.usage.output_tokens+" ra":"chưa có số liệu")+"."}catch(err){if(active===epoch)out.textContent=err.message+" Không tự thử lại."}finally{busy=false}};box.append(b,out);el("rows").append(box)}}catch(err){reset();el("status").textContent=err.message}finally{el("password").value="";busy=false;el("login").disabled=false}};
if(!allowed){el("login").disabled=true;el("status").textContent="Chỉ mở từ Preview 22."}

async function refreshBudget(){
 budgetSnapshot=null;el("budget-settle").disabled=true;
 const e=epoch;const d=await api({action:"budget"});if(e!==epoch)return;
 const s=d.snapshot;if(!s||!Number.isSafeInteger(s.count)||!Number.isSafeInteger(s.releaseVnd))throw Error("Không xác minh được số liệu.");
 budgetSnapshot=s;
 el("budget-info").textContent=s.count?"Có "+s.count+" lượt thành công đã ghi nhận token, tạm giữ "+s.releaseVnd+"đ. Thời gian (UTC): "+s.from+" đến "+s.to+". Token: "+s.inputTokens+" vào / "+s.outputTokens+" ra. Chỉ xác nhận sau khi kiểm tra Billing cùng tài khoản và khoảng thời gian không phát sinh phí.":"Chưa có lượt mới đủ bằng chứng đối soát. Khoản cũ hoặc chưa rõ kết quả vẫn được giữ.";
 el("budget-settle").disabled=s.count===0;
}
el("budget-refresh").onclick=async()=>{if(busy||!token)return;busy=true;try{await refreshBudget()}catch(e){el("budget-info").textContent=e.message}finally{busy=false}};
el("budget-settle").onclick=async()=>{const s=budgetSnapshot;if(busy||!token||!s?.count)return;if(!confirm("Anh/chị đã kiểm tra Billing của đúng tài khoản Groq chứa khóa riêng và xác nhận mọi lượt trong khoảng thời gian hiển thị đều có chi phí thực tế $0? Hoàn "+s.releaseVnd+"đ tạm giữ, không phải hoàn tiền từ Groq."))return;
 busy=true;el("budget-settle").disabled=true;const e=epoch;try{const d=await api({action:"reconcile_free",digest:s.digest,confirm:true,zeroBillingConfirmed:true,sameDedicatedAccount:true});if(e!==epoch)return;budgetSnapshot=null;el("budget-info").textContent="Đã đối soát theo xác nhận Owner và giải phóng "+d.settledVnd+"đ. Không gọi AI."}catch(err){if(e===epoch)el("budget-info").textContent=err.message+" Hãy kiểm tra lại số liệu."}finally{busy=false}
};

const roleNames={director:"Director",analyst:"Analyst",planner:"Planner",marketing:"Marketing",publisher:"Publisher",care:"Customer Care",sales:"Sales",compliance:"Compliance",monitor:"System Monitor",auditor:"Auditor",rootcause:"Root Cause Analyst",engineer:"Software Engineer",qa:"QA",security:"Security & Recovery"};
const reasonNames={aggregate_report:"Đọc báo cáo tổng hợp",analytics_connector_not_integrated:"Chưa tích hợp dữ liệu phân tích",verified_timing_evidence_needed:"Cần dữ liệu giờ đăng",approved_source_and_creative_qa_needed:"Cần nguồn và QA nội dung",legacy_reconciliation:"Cần đối soát lịch cũ",scheduler_snapshot_ok:"Kiểm tra trạng thái scheduler",scheduler_review:"Cần kiểm tra scheduler",faq_switch_on:"FAQ đang bật (không xác minh giao nhận)",faq_switch_off:"FAQ đang tắt",consent_and_rbo_live_acceptance:"Cần nghiệm thu đồng ý và chuyển RBO",budget_provider_switch_review:"Kiểm tra ngân sách, nhà cung cấp và công tắc",scheduler_snapshot:"Đọc trạng thái worker",aggregate_integrity_review:"Kiểm tra chỉ số tổng hợp",requires_incident_evidence:"Cần bằng chứng sự cố",requires_verified_isolated_patch:"Cần bản sửa riêng đã kiểm thử",independent_release_acceptance:"Cần nghiệm thu độc lập",no_live_security_audit_in_this_report:"Chưa kiểm toán bảo mật thật"};
el("ops-refresh").onclick=async()=>{
 if(busy||!allowed||!token)return;busy=true;const e=epoch;el("ops-refresh").disabled=true;el("ops-tasks").replaceChildren();priorityRows.replaceChildren();readinessRows.replaceChildren();el("ops-info").textContent="Đang đọc trạng thái...";
 try{
 const r=await fetch(CONFIG.supabaseUrl+"/functions/v1/fanpage-agent-ops-qa-v1",{method:"POST",headers:{apikey:CONFIG.publishableKey,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({action:"inspect"}),cache:"no-store",signal:AbortSignal.timeout(15000)});
 const d=await r.json();if(e!==epoch)return;
 if(!r.ok||d.scope!=="owner_preview_read_only"||d.releaseAllowed!==false||d.liveActivationAllowed!==false||d.liveWrites!==0||d.providerInferenceCalls!==0||!Array.isArray(d.tasks)||d.tasks.length!==14||!d.snapshot)throw Error("Chưa xác minh được báo cáo.");
 const s=d.snapshot;
 el("ops-info").textContent="Thời điểm: "+new Date(d.observedAt).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})+"\nNgân sách khả dụng: "+(d.budgetAvailable===null?"Chưa xác minh":d.budgetAvailable.toLocaleString("vi-VN")+"đ")+"\nLuồng mới: Scheduler nội bộ (ứng viên); không chuyển lịch sang Meta.\nLịch từ xa cũ cần đối soát: "+s.legacy_remote_scheduled+" · Quá hạn: "+s.overdue_queued+" · Mắc kẹt: "+s.stuck_jobs+"\nFAQ: "+(s.faq_enabled?"Bật":"Tắt")+" · AI toàn diện: "+(s.full_ai_enabled?"Bật":"Tắt")+"\nChỉ kiểm tra hiện trạng, không xác nhận Agent đang vận hành.";
 const readiness=d.readinessEvidence?reviewReadiness(d.readinessEvidence.topics,d.readinessEvidence.counts):null;
 if(readiness){const c=readiness.counts;readinessRows.append(node("p","Roster cũ: Production "+c.live_rbo_prelim+" · Preview cũ "+c.preview_rbo_prelim+". Xem danh sách RBO KHCN-TASK đã xác minh riêng bên dưới."),node("p","Hàng đợi nội bộ: "+c.internal_queued+" · lịch từ xa cũ: "+c.old_scheduled+" · chưa rõ kết quả: "+c.uncertain+" · bản ghi đã xác minh đăng trong DB (mọi thời điểm): "+c.verified_published_all),node("p","Đối chiếu theo URL nguồn, hash và phiên bản. Chỉ điều kiện sơ bộ; không xác nhận đủ nội dung, không đồng bộ tự động."));for(const t of readiness.topics)readinessRows.append(node("p",t.source_id+" · Groq "+t.live_count+" · Kho Preview "+t.preview_count+" · khớp "+t.matching_preview));}else readinessRows.append(node("p","Chưa có bằng chứng đối chiếu từ máy chủ. Không suy ra đã đồng bộ."));
 if(readiness){const w=readinessWorklist(readiness.topics,readiness.counts);if(!w)throw Error("Không đủ bằng chứng.");const labels={VERIFY_MATCH:"Rà soát nội dung đã khớp dấu vân tay",REVIEW_PUBLIC_SOURCE_VERSION:"Đối chiếu nguồn/phiên bản, trình duyệt",RESEARCH_OFFICIAL_SOURCE:"Nghiên cứu nguồn chính thức"};readinessRows.append(node("h3","Danh sách xử lý Kho tri thức"));for(const k of w.knowledge)readinessRows.append(node("p",k.source_id+" · "+labels[k.action]));readinessRows.append(node("h3","Điều phối 14 vai trò từ dữ liệu thật (chỉ đề xuất)"));for(const t of w.tasks)readinessRows.append(node("p","AI "+roleNames[t.agent]+" · "+t.action+" · Chờ nghiệm thu"));readinessRows.append(node("p","Không tự sao chép, phê duyệt, phân công hoặc gửi tin."));}
 const priorities=fivePriorities(d);if(!priorities)throw Error("Không đủ bằng chứng kiểm tra.");for(const p of priorities)priorityRows.append(node("p",p.id+" · "+(p.state==="HOLD"?"Cần xử lý":"Cần nghiệm thu")+" · "+p.reason));
 for(const t of d.tasks){if(!Object.hasOwn(roleNames,t.agent)||!Object.hasOwn(reasonNames,t.reason)||!["inspected","pending","hold"].includes(t.state))throw Error("Báo cáo không hợp lệ.");el("ops-tasks").append(node("p","AI "+roleNames[t.agent]+" — "+({inspected:"Đã kiểm tra",pending:"Chưa nghiệm thu",hold:"Cần xử lý"}[t.state])+" · "+reasonNames[t.reason]));}
 }catch(err){if(e===epoch){el("ops-tasks").replaceChildren();priorityRows.replaceChildren();readinessRows.replaceChildren();el("ops-info").textContent="Không đọc được báo cáo thực tế. Không thay đổi dữ liệu."}}
 finally{busy=false;el("ops-refresh").disabled=false}
};

const priorityRows=node("section","");
const readinessRows=node("section","");readinessRows.setAttribute("role","status");
const analyticsInput=document.createElement("input");analyticsInput.type="file";analyticsInput.accept=".json,application/json";analyticsInput.id="private-analytics-input";
const analyticsLabel=node("label","Tệp JSON tổng hợp");analyticsLabel.htmlFor=analyticsInput.id;analyticsLabel.append(analyticsInput);
const analyticsResult=node("p","Chưa nhập.");analyticsResult.setAttribute("role","status");
const analyticsHelp=node("p","Chỉ số tổng hợp đã loại bỏ nội dung, mã bài đăng và dữ liệu khách hàng. Tệp được xử lý trong bộ nhớ trình duyệt, không tải lên máy chủ và không gọi AI. Nguồn nhập chưa được máy chủ xác minh. Không tự đăng bài.");
el("ops").append(node("h3","5 nhóm ưu tiên"),priorityRows,node("h3","Đối chiếu Kho tri thức, RBO và Scheduler"),readinessRows,node("h3","Analyst & Planner — phân tích số liệu riêng"),analyticsHelp,analyticsLabel,analyticsResult);
analyticsInput.onchange=async()=>{
 const f=analyticsInput.files?.[0],e=epoch;
 analyticsResult.textContent="Đang kiểm tra...";
 try{
  if(!allowed||!token||!f||f.size>131072)throw Error("Không đủ điều kiện.");
  const data=JSON.parse(await f.text());if(e!==epoch||!token)return;
  const adapted=Object.hasOwn(data??{},"postResponse")?adaptMetricool(data):null;
  const r=adapted?(adapted.status==="REVIEW"?reviewAnalytics(adapted.snapshot):null):reviewAnalytics(data);if(!r)throw Error("Dữ liệu không hợp lệ.");
  const fmt=n=>n.toLocaleString("vi-VN");
  const timing=r.slots.map(s=>"Ngày ISO "+s.day+" · "+String(s.hour).padStart(2,"0")+":00 · điểm "+fmt(s.score)).join("\n");
  analyticsResult.textContent="Nguồn nhập riêng, chưa xác thực trực tiếp trên máy chủ.\nKỳ "+r.from+" đến "+r.to+"\nNgười theo dõi: "+fmt(r.followers)+"\nBài có số liệu: "+r.posts+" · Tổng tiếp cận cộng theo bài: "+fmt(r.reach)+"\nTương tác: "+fmt(r.interactions)+"\n"+(r.smallSample?"Mẫu nhỏ, không suy ra hiệu quả dài hạn.\n":"")+(r.topShare===null?"":"Tỷ trọng bài cao nhất: "+(r.topShare*100).toFixed(1)+"%\n")+(timing?"Khung thử nghiệm, không phải giờ vàng xác minh:\n"+timing:"Chưa có đủ điểm giờ đăng còn hiệu lực.")+"\nKhông tự lên lịch hoặc đăng bài.";
 }catch{if(e===epoch)analyticsResult.textContent="Tệp bị từ chối. Không gửi dữ liệu.";}
 finally{if(e===epoch)analyticsInput.value="";}
};

const qualityInput=document.createElement("input");qualityInput.type="file";qualityInput.accept=".json,application/json";qualityInput.id="private-quality-input";
const qualityLabel=node("label","Tệp đánh giá tổng hợp (không chứa hội thoại)");qualityLabel.htmlFor=qualityInput.id;qualityLabel.append(qualityInput);
const qualityResult=node("p","Chưa nhập.");qualityResult.setAttribute("role","status");
el("ops").append(node("h3","QA — nghiệm thu chất lượng độc lập"),node("p","Chỉ nhập điểm boolean và mã ca giả lập. Không nhập hội thoại, thông tin khách hoặc khóa. Cần ít nhất 100 ca/kênh, 10 ca/loại, 95% mỗi kênh và 0 lỗi nghiêm trọng. Tệp chỉ ở bộ nhớ trình duyệt; cờ xác nhận không chứng minh kiểm duyệt độc lập."),qualityLabel,qualityResult);
qualityInput.onchange=async()=>{const f=qualityInput.files?.[0],e=epoch;qualityResult.textContent="Đang kiểm tra...";
 try{if(!allowed||!token||!f||f.size>2097152)throw Error("blocked");const d=JSON.parse(await f.text());if(e!==epoch||!token)return;if(!d||typeof d!=="object"||Array.isArray(d)||Object.keys(d).length!==2||!Object.hasOwn(d,"rows")||!Object.hasOwn(d,"manifest"))throw Error("invalid");
 const r=evaluateConversationQuality(d.rows,d.manifest);qualityResult.textContent=(r.status==="METRIC_GATE_ONLY"?"Đạt ngưỡng số học; cần xác minh độc lập và đúng SHA":"Chưa đủ điều kiện")+(r.results?"\n"+r.results.map(x=>x.channel+" · "+x.passed+"/"+x.total+" · "+(x.rate===null?"N/A":(x.rate*100).toFixed(1)+"%")+" · lỗi nghiêm trọng: "+x.critical).join("\n")+"\nSHA được khai báo: "+r.candidateCommit:"")+"\nKhông cho phép phát hành.";
 }catch{if(e===epoch)qualityResult.textContent="Tệp bị từ chối. Không tải dữ liệu lên máy chủ.";}finally{if(e===epoch)qualityInput.value="";}};
const checklist=[["analyticsAuthorized","Kết nối analytics được cấp quyền"],["marketingSourcesVerified","Nguồn TPBank đúng hiệu lực"],["marketingMetaReview","Kiểm duyệt chính sách nội dung Facebook (không phải chuyển lịch)"],["marketingAssetReview","Kiểm duyệt tài sản thương hiệu"],["rboRosterApproved","RBO được duyệt"],["slaApproved","SLA được duyệt"],["handoffE2E","Chuyển giao E2E"],["repairRollbackE2E","Sửa lỗi và rollback E2E"],["securityApproval","Bảo mật được duyệt"],["exactCommitQA","QA đúng SHA"],["ownerAcceptance","Owner nghiệm thu"]];
el("ops").append(node("h3","Điều kiện phát hành"),node("p","Các điều kiện cần bằng chứng độc lập; không đánh dấu PASS tự động."),...checklist.map(x=>node("p","Chờ bằng chứng · "+x[1])));

const queueResult=node("p","Chưa đọc hàng đợi.");queueResult.setAttribute("role","status");
let queueRun=null;
const queueButtons=[["list","Đọc hàng đợi"],["enqueue","Tạo đợt 14 vai trò"],["tick","Thực thi tối đa 4 nhiệm vụ kiểm tra"],["cancel","Dừng nhiệm vụ còn chờ"]].map(([action,label])=>{
 const button=node("button",label);button.type="button";
 button.onclick=async()=>{
  if(busy||!allowed||!token)return;
  if(action!=="list"&&!confirm("Xác nhận thao tác trên hàng đợi Preview? Không gọi AI, không đăng bài, không chuyển khách."))return;
  if(["tick","cancel"].includes(action)&&!queueRun){queueResult.textContent="Đọc hoặc tạo đợt trước.";return;}
  busy=true;const e=epoch;try{
   const b=action==="list"?{action}:{action,runId:action==="enqueue"?crypto.randomUUID():queueRun,confirm:true};
   const r=await fetch(CONFIG.supabaseUrl+"/functions/v1/fanpage-agent-queue-v2-preview",{method:"POST",headers:{apikey:CONFIG.publishableKey,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(b),cache:"no-store",signal:AbortSignal.timeout(20000)});
   const d=await r.json();if(e!==epoch)return;
   if(!r.ok||d.scope!=="isolated_preview_queue"||d.liveWrites!==0||d.externalCalls!==0||d.sent!==false||d.releaseAllowed!==false||!Array.isArray(d.tasks))throw Error("Chưa có bằng chứng hàng đợi.");
   if(d.run===null){queueRun=null;queueResult.textContent="Chưa có đợt.";return;}
   if(typeof d.run?.id!=="string"||!/^[a-f0-9-]{36}$/i.test(d.run.id)||d.tasks.length!==14||new Set(d.tasks.map(t=>t.agent)).size!==14||d.tasks.some(t=>!Object.hasOwn(roleNames,t.agent)||!["queued","inspected","review_required","blocked","cancelled"].includes(t.state)))throw Error("Báo cáo không hợp lệ.");
   queueRun=d.run.id;const labels={queued:"Chờ chạy",inspected:"Đã kiểm tra",review_required:"Cần người duyệt",blocked:"Đang chặn",cancelled:"Đã dừng"};
   queueResult.textContent="Đợt "+d.run.id.slice(0,8)+" · "+d.tasks.filter(t=>t.state==="queued").length+"/14 còn chờ.\n"+d.tasks.map(t=>"AI "+roleNames[t.agent]+" · "+labels[t.state]+(typeof t.metric==="number"?" · "+t.metric:"")+(typeof t.result_code==="string"?" · "+t.result_code:"")).join("\n")+"\nKhông tự động phát hành; kiểm tra theo quy tắc không phải 14 mô hình AI độc lập.";
  }catch(err){if(e===epoch)queueResult.textContent=err.message||"Chưa đọc được.";}finally{busy=false;}
 };return button;
});
const queuePanel=node("section","");queuePanel.append(node("h3","Hàng đợi thực thi Preview có lưu vết"),node("p","Nhiệm vụ kiểm tra tổng hợp thật; chạy theo lệnh Owner, tối đa bốn việc/lượt. Các tác vụ cần phê duyệt bị chặn. Không lưu hội thoại, không gọi Groq, không chuyển lịch Meta."),...queueButtons,queueResult);
el("ops").append(queuePanel);
const rboPanel=makeRboOwnerPanel({node,token:()=>token,epoch:()=>epoch});el("ops").append(rboPanel.box);const knowledgePanel=makeIntegratedKnowledgePanel({node,token:()=>token,epoch:()=>epoch,onExpired:()=>{reset();el("status").textContent="Phiên Owner đã hết hạn. Vui lòng đăng nhập lại; không có thao tác duyệt tự động.";el("signin").scrollIntoView({block:"start"});}});el("ops").append(knowledgePanel.box);
