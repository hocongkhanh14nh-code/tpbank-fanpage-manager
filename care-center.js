import {scanPost} from "./care-policy.js";
const ACTIONS=[["cancel_approval","Hủy phê duyệt","Chuyển về Nháp, bỏ lịch dự kiến và hiệu lực duyệt."],["cancel_schedule","Hủy lịch đăng","Bỏ lịch dự kiến, giữ nguyên hiệu lực duyệt."],["archive_post","Hủy bài viết","Chuyển vào kho lưu trữ, không xóa nội dung hay ảnh."],["restore_post","Khôi phục bài","Chuyển về Nháp, không tự đặt lịch hay duyệt lại."]];
const CAT={faq:"Câu trả lời chuẩn",sensitive:"Thông tin nhạy cảm",complaint:"Khiếu nại",loan_or_rate:"Vay vốn / lãi suất / phí",lead:"Nhu cầu tư vấn",interest:"Quan tâm sản phẩm",unknown:"Chưa xác minh"};
export function policyPanel(el,item){
 const warnings=scanPost((item.title||"")+"\n"+(item.body||""));
 return el("section",{class:"workspace-card",id:"post-policy-risk"},el("h3",{text:"Kiểm tra tuân thủ"}),el("details",{class:"v51-fold policy-guide"},el("summary",{text:"Phạm vi kiểm tra"}),el("p",{class:"hint",text:"Cảnh báo hỗ trợ rà soát, không thay thế kiểm duyệt Meta."})),warnings.length?warnings.map(w=>el("p",{class:w.level==="HIGH"?"alert alert-error":"hint",text:w.level+" · "+w.label})):el("p",{class:"hint",text:"Không phát hiện mẫu cảnh báo hiện có; vẫn cần kiểm tra nguồn, hình ảnh và ngữ cảnh."}));
}
export function lifecyclePanel({el,item,call,onChanged}){
 if(!["approved","archived","scheduled"].includes(item.status))return null;
 const info=el("p",{role:"status",id:"lifecycle-status",class:"hint"});
 const history=el("div",{id:"lifecycle-history"});
 const actionBox=el("div",{class:"confirm",hidden:true});let busy=false;
 const reason=el("textarea",{id:"lifecycle-reason",maxlength:1000,rows:3,placeholder:"Nhập lý do (tối thiểu 3 ký tự)"});
 const panel=el("section",{class:"workspace-card",id:"lifecycle-actions"},el("h3",{text:"Điều hành bài viết"}),el("p",{class:"hint",text:"Giữ nguyên nội dung và hình ảnh. Bài đã hẹn giờ bên ngoài cần xác minh trước khi thay đổi trạng thái."}));
 const buttons=el("div",{class:"row"});
 const lock=v=>{busy=v;for(const b of panel.querySelectorAll("button"))b.disabled=v||b.dataset.alwaysDisabled==="true";};
 const load=async()=>{try{const r=await call("lifecycle_history",{id:item.id});if(!panel.isConnected)return;history.replaceChildren(...((r.items||[]).length?r.items.map(x=>el("p",{class:"hint",text:[new Date(x.created_at).toLocaleString("vi-VN"),ACTIONS.find(a=>a[0]===x.action)?.[1]||x.action,x.reason].filter(v=>v!=null&&!/^(?:null|undefined|\s*)$/i.test(String(v).trim())).join(" · ")})): [el("p",{class:"hint",text:"Chưa có lịch sử hủy / khôi phục V3.7."})]));}catch(e){if(panel.isConnected)history.textContent=e.message;}};
 for(const [action,label,desc] of ACTIONS){
  if(item.status==="archived"&&action!=="restore_post"||item.status!=="archived"&&action==="restore_post")continue;
  const disabled=item.status==="scheduled"||(action==="cancel_schedule"&&!item.scheduled_at);
  const btn=el("button",{class:action==="archive_post"?"btn btn-reject":"btn btn-ghost",type:"button","data-lifecycle":action,"data-always-disabled":String(disabled),disabled:disabled||undefined,text:label,onclick:()=>{
   if(busy)return;reason.value="";info.textContent="";
   const externalAck=action==="cancel_approval"?el("input",{type:"checkbox",id:"metricool-revoke-ack"}):null;
   const yes=el("button",{class:"btn btn-primary",type:"button",id:"lifecycle-confirm",text:"Xác nhận "+label.toLowerCase(),onclick:async()=>{
    if(busy)return;if(reason.value.trim().length<3){info.textContent="Nhập lý do tối thiểu 3 ký tự.";return;}
    if(externalAck&&!externalAck.checked){info.textContent="Cần kiểm tra và xác nhận đã hủy lịch Metricool (nếu có), không có bài đã đăng và không sử dụng gói chuyển cũ.";return;}
    lock(true);info.textContent="Đang kiểm tra trạng thái và lịch Meta…";
    try{const r=await call(action,{id:item.id,reason:reason.value.trim(),confirm:true,expected_updated_at:item.updated_at,...(externalAck?{metricool_checked:externalAck.checked}:{})});if(!r.item?.id)throw Error("Chưa xác nhận thành công.");if(panel.isConnected)await onChanged(r.item,label);}
    catch(e){if(panel.isConnected)info.textContent=e.message;}finally{if(panel.isConnected)lock(false);}
   }});
   actionBox.replaceChildren(el("p",{text:desc}),externalAck?el("div",{},el("a",{href:"https://app.metricool.com/",target:"_blank",rel:"noopener noreferrer",text:"Mở Metricool để hủy đúng lịch"}),el("label",{class:"ack",for:"metricool-revoke-ack"},externalAck," Tôi đã đối soát: bài chưa đăng, không còn lịch Metricool và sẽ không sử dụng gói chuyển cũ.")):null,el("label",{for:"lifecycle-reason",text:"Lý do"}),reason,el("div",{class:"row"},yes,el("button",{class:"btn btn-ghost",type:"button",text:"Quay lại",onclick:()=>{actionBox.hidden=true;}})));actionBox.hidden=false;reason.focus();
  }});
  buttons.append(btn);
 }
 panel.append(buttons,actionBox,info,el("a",{href:"https://business.facebook.com/latest/",target:"_blank",rel:"noopener noreferrer",text:"Mở Meta Business Suite để đối soát lịch"}),el("div",{class:"row"},el("button",{class:"btn btn-ghost",type:"button",text:"Xem lịch sử hủy",onclick:load})),history);
 return panel;
}
export async function renderCare({el,target,call,readLive=null,controlPanel=null}){
 const status=el("p",{id:"care-status",role:"status",class:"hint",text:"Đang kiểm tra trạng thái kết nối…"});
 const summary=el("div",{id:"care-summary"});
 const readiness=el("div",{id:"care-readiness"}),webhookInfo=el("div",{id:"care-webhook-info"}),receiptBox=el("div",{id:"care-receipts"}),scheduleBox=el("div",{id:"care-schedules"});
 const entries=el("div",{id:"care-knowledge-list"});
 const question=el("input",{id:"care-question",type:"text",maxlength:300,placeholder:"Câu hỏi chuẩn"});
 const answer=el("textarea",{id:"care-answer",rows:4,maxlength:2000,placeholder:"Câu trả lời công khai đã đối chiếu"});
 const source=el("input",{id:"care-source",type:"url",placeholder:"https://tpb.vn/..."});
 const from=el("input",{id:"care-from",type:"date"}),until=el("input",{id:"care-until",type:"date"});
 const ack=el("input",{id:"care-public-confirm",type:"checkbox"});
 const kStatus=el("p",{id:"care-knowledge-status",role:"status",class:"hint"});
 const testText=el("textarea",{id:"care-test-text",maxlength:500,rows:3,placeholder:"Chỉ nhập tình huống giả lập, không nhập thông tin khách hàng thật."});
 const channel=el("select",{id:"care-channel"},el("option",{value:"messenger",text:"Messenger"}),el("option",{value:"comment",text:"Bình luận"}));
 const testOut=el("div",{id:"care-test-result",role:"status"});
 const hist=el("div",{id:"care-history"});let busy=false;
 const alive=()=>target.isConnected&&!target.hidden;
 const field=(label,id,node)=>el("div",{class:"field"},el("label",{for:id,text:label}),node);
 const stat=async()=>{try{const [r,live]=await Promise.all([call("care_status"),readLive?readLive().catch(()=>null):Promise.resolve(null)]);if(!alive())return;readiness.replaceChildren(el("p",{class:"hint",text:"Webhook: "+(r.webhook_verified?"Đã xác minh":"Chưa xác minh")+" · Sự kiện 7 ngày: "+(r.webhook_receipts?.total??0)}));const f=live?.faq_live;status.textContent=(r.connected?"Đã kết nối Fanpage":"Chưa kết nối Fanpage")+(readLive?(f?" · Messenger "+(f.messenger_effective?"BẬT":"TẮT")+" · Bình luận "+(f.comment_effective?"BẬT":"TẮT"):" · Chưa xác minh trạng thái phản hồi thật"):" · Tự trả lời: TẮT ngoài phiên thử · Groq: TẮT");const stats=Array.isArray(f?.stats)?f.stats:[];const sum=states=>stats.filter(x=>states.includes(x.state)).reduce((n,x)=>n+Number(x.n||0),0);const cells=readLive?(f?[["FAQ có hiệu lực",live.knowledge?.effective],["Meta xác nhận gửi",sum(["sent"])],["Cần đối chiếu",sum(["handoff","failed","uncertain","rate_limited"])],["Đang xử lý",sum(["reserved"])]]:[["FAQ có hiệu lực","—"],["Meta xác nhận gửi","—"],["Cần đối chiếu","—"],["Đang xử lý","—"]]):[["FAQ còn hiệu lực",r.knowledge?.effective],["Lượt thử",r.stats?.total],["Soạn theo mẫu",r.stats?.template],["Chuyển người xử lý",r.stats?.handoff]];summary.replaceChildren(el("p",{class:"hint",text:"Quyền Meta chưa có: "+((r.missing_scopes||[]).join(", ")||"Không phát hiện thiếu trong dữ liệu đã lưu.")}),el("div",{class:"workspace-metrics"},...cells.map(([l,n])=>el("div",{class:"workspace-metric v51-status-tile"},el("small",{text:l}),el("strong",{text:String(n??"—")})))));}catch(e){if(alive())status.textContent=e.message;}};
 const list=async()=>{try{const r=await call("knowledge_list");if(!alive())return;entries.replaceChildren(...((r.items||[]).length?r.items.map(k=>el("div",{class:"workspace-row"},el("div",{class:"workspace-grow"},el("strong",{text:k.question}),el("small",{text:k.answer}),el("small",{text:k.valid_from+" – "+k.valid_until+" · "+(k.active?"Đã duyệt / kiểm tra hạn":"Đã ngừng sử dụng")}),el("a",{href:k.source_url,target:"_blank",rel:"noopener noreferrer",text:"Nguồn TPBank"})),k.active?el("button",{class:"btn btn-reject",type:"button",text:"Ngừng sử dụng",onclick:async()=>{if(busy||!confirm("Ngừng sử dụng câu trả lời này?"))return;busy=true;try{await call("knowledge_revoke",{id:k.id,confirm:true});await list();await stat();}catch(e){kStatus.textContent=e.message;}finally{busy=false;}}}):null)): [el("p",{class:"hint",text:"Chưa có câu trả lời được Owner duyệt."})]));}catch(e){if(alive())entries.textContent=e.message;}};
 const add=el("button",{id:"care-knowledge-add",class:"btn btn-primary",type:"button",text:"Lưu và duyệt câu trả lời chuẩn",onclick:async()=>{
 if(busy)return;if(!ack.checked||!question.value.trim()||!answer.value.trim()||!source.value||!from.value||!until.value){kStatus.textContent="Nhập đủ thông tin và xác nhận nguồn công khai, hiệu lực.";return;}
 busy=true;add.disabled=true;kStatus.textContent="Đang lưu…";try{await call("knowledge_save",{question:question.value.trim(),answer:answer.value.trim(),source_url:source.value,valid_from:from.value,valid_until:until.value,confirm_public:true});if(alive()){question.value=answer.value=source.value="";ack.checked=false;kStatus.textContent="Đã lưu câu trả lời chuẩn.";await list();await stat();}}catch(e){if(alive())kStatus.textContent=e.message;}finally{busy=false;add.disabled=false;}
 }});
 const grant=el("button",{id:"care-grant-permissions",class:"btn btn-primary",type:"button",text:"Cấp lại quyền Meta",onclick:async()=>{
 if(busy)return;busy=true;grant.disabled=true;status.textContent="Đang mở Facebook để cấp quyền…";
 try{const r=await call("start_care_oauth");const target=new URL(r.auth_url);if(target.origin!=="https://www.facebook.com"||!/^\/v\d+\.\d+\/dialog\/oauth$/.test(target.pathname))throw Error("Đường dẫn ủy quyền không hợp lệ.");location.assign(target.href);}
 catch(e){if(alive())status.textContent=e.message;}finally{busy=false;grant.disabled=false;}
 }});
 const setup=el("button",{id:"care-webhook-setup",class:"btn btn-primary",type:"button",text:"Lấy cấu hình Webhook",onclick:async()=>{
 if(busy)return;busy=true;setup.disabled=true;webhookInfo.textContent="Đang lấy cấu hình…";
 try{const r=await call("webhook_setup");if(!alive())return;
 const cb=el("input",{readonly:true,type:"url",id:"care-callback-url",value:r.callback_url});
 const token=el("input",{readonly:true,type:"password",id:"care-verify-token",value:r.verify_token,autocomplete:"off"});
 const copy=(field,label)=>el("button",{class:"btn btn-ghost",type:"button",text:label,onclick:async()=>{try{await navigator.clipboard.writeText(field.value);setupStatus.textContent="Đã sao chép.";}catch{field.type="text";field.focus();field.select();setupStatus.textContent="Hãy sao chép thủ công; không gửi Verify Token qua chat.";}}});
 const setupStatus=el("p",{role:"status",class:"hint"});
 webhookInfo.replaceChildren(el("p",{class:"hint",text:"Chỉ Owner: dán Callback URL và Verify Token vào Meta for Developers. Đăng ký messages và feed sau khi được cấp quyền. Không chia sẻ token."}),field("Callback URL","care-callback-url",cb),copy(cb,"Sao chép Callback URL"),field("Verify Token","care-verify-token",token),copy(token,"Sao chép Verify Token"),el("a",{href:"https://developers.facebook.com/apps/",target:"_blank",rel:"noopener noreferrer",text:"Mở Meta for Developers"}),setupStatus);
 }catch(e){if(alive())webhookInfo.textContent=e.message;}finally{busy=false;setup.disabled=false;}
 }});
 const receiptBtn=el("button",{id:"care-webhook-receipts",class:"btn btn-ghost",type:"button",text:"Kiểm tra sự kiện Webhook",onclick:async()=>{
 try{const r=await call("webhook_history");if(!alive())return;receiptBox.replaceChildren(...((r.items||[]).length?r.items.map(x=>el("p",{class:"hint",text:new Date(x.received_at).toLocaleString("vi-VN")+" · "+x.channel+" · "+(CAT[x.category]||x.category)+" · "+x.outcome})): [el("p",{class:"hint",text:"Chưa nhận được sự kiện hợp lệ."})]));await stat();}catch(e){if(alive())receiptBox.textContent=e.message;}
 }});
 const schedules=el("button",{id:"care-meta-schedules",class:"btn btn-ghost",type:"button",text:"Kiểm tra bài hẹn giờ Facebook",onclick:async()=>{
 if(busy)return;busy=true;schedules.disabled=true;scheduleBox.textContent="Đang đọc lịch Meta…";
 try{const r=await call("schedule_diagnostics");if(!alive())return;const items=r.items||[];scheduleBox.replaceChildren(el("p",{class:"hint",text:items.length?"Đã đọc "+items.length+" bài hẹn giờ"+(r.has_more?" (còn trang tiếp theo)":"")+". Chỉ đọc, chưa hủy lịch.":"Meta trả về danh sách lịch rỗng."}),...items.map(x=>el("div",{class:"workspace-row"},el("div",{class:"workspace-grow"},el("strong",{text:x.message||"(Không có nội dung chữ)"}),x.id!=null&&!/^(?:null|undefined|\s*)$/i.test(String(x.id).trim())?el("small",{text:"Mã Meta: "+x.id}):el("small",{text:"Mã Meta: Chưa xác minh"}),el("small",{text:"Lịch: "+String(x.scheduled_publish_time??"Chưa rõ")})))));}
 catch(e){if(alive())scheduleBox.textContent=e.message;}finally{busy=false;schedules.disabled=false;}
 }});
 const history=async()=>{try{const r=await call("care_history");if(alive())hist.replaceChildren(...((r.items||[]).length?r.items.map(x=>el("p",{class:"hint",text:new Date(x.created_at).toLocaleString("vi-VN")+" · "+(CAT[x.category]||x.category)+" · "+(x.outcome==="handoff"?"Chuyển nhân viên":"Soạn theo mẫu")+" · "+x.channel})): [el("p",{class:"hint",text:"Chưa có lượt thử."})]));}catch(e){if(alive())hist.textContent=e.message;}};
 const run=el("button",{id:"care-run",class:"btn btn-primary",type:"button",text:"Soạn thử – không gửi",onclick:async()=>{if(busy||!testText.value.trim())return;busy=true;run.disabled=true;testOut.textContent="Đang phân loại…";try{const r=await call("care_test",{text:testText.value.trim(),channel:channel.value,synthetic:true});if(alive()){testOut.replaceChildren(el("strong",{text:(CAT[r.category]||r.category)+" · "+(r.outcome==="handoff"?"Chuyển người phụ trách":"Bản nháp theo mẫu")}),el("p",{text:r.answer}),el("p",{class:"hint",text:"Chưa gửi cho khách hàng."}));testText.value="";await stat();await history();}}catch(e){if(alive())testOut.textContent=e.message;}finally{busy=false;run.disabled=false;}}});
 target.replaceChildren(el("header",{class:"workspace-heading care-heading",id:"care-heading"},el("h2",{text:"Chăm sóc khách hàng AI"}),el("a",{id:"care-operations-link",class:"btn btn-primary",href:"./customer-service-v1/operations.html",text:"Mở trung tâm nghiệp vụ"})),controlPanel,el("section",{class:"workspace-card"},status,summary,readiness,el("p",{class:"hint",text:"Quản lý phản hồi thực tế tại AI Customer Center."}),el("div",{class:"care-actions"},el("a",{class:"btn btn-ghost",href:"./customer-service-v1/status.html",text:"Trạng thái & ngân sách"}),el("a",{class:"btn btn-ghost",href:"https://business.facebook.com/latest/inbox/",target:"_blank",rel:"noopener noreferrer",text:"Hộp thư Meta"})),el("details",{class:"v51-fold care-technical"},el("summary",{text:"Kết nối & kiểm tra Meta"}),el("div",{class:"care-actions"},grant,setup,receiptBtn,schedules),webhookInfo,receiptBox,scheduleBox)),el("section",{class:"workspace-card hybrid-import"},el("h3",{text:"Kho kiến thức sản phẩm TPBank"}),el("p",{class:"hint",text:"Chỉ sử dụng nguồn công khai đã duyệt. Không nhập dữ liệu khách hàng."}),field("Câu hỏi","care-question",question),field("Câu trả lời","care-answer",answer),field("Nguồn chính thức","care-source",source),field("Hiệu lực từ","care-from",from),field("Hiệu lực đến","care-until",until),el("label",{for:"care-public-confirm",class:"ack"},ack," Đã đối chiếu nguồn công khai và hiệu lực."),add,kStatus,entries),el("section",{class:"workspace-card hybrid-import"},el("h3",{text:"Kiểm thử hộp thư / bình luận"}),el("p",{class:"hint",text:"Mô phỏng, không gửi tin thật."}),field("Kênh giả lập","care-channel",channel),field("Tình huống giả lập","care-test-text",testText),run,testOut),el("section",{class:"workspace-card hybrid-import"},el("h3",{text:"Lịch sử và thống kê kiểm thử"}),el("p",{class:"hint",text:"Nhật ký mô phỏng, không phải dữ liệu khách hàng thật."}),hist));
 if(readLive){for(const section of [...target.querySelectorAll(":scope > .hybrid-import")]){if(section===controlPanel)continue;const title=section.querySelector("h3")?.textContent;if(!title)continue;const fold=el("details",{class:"workspace-card v51-fold"},el("summary",{text:title}));section.replaceWith(fold);fold.append(...section.childNodes);fold.querySelector("h3")?.remove();
 const lazy=fold.contains(entries)?list:fold.contains(hist)?history:null;if(lazy){let loaded=false;fold.addEventListener("toggle",()=>{if(fold.open&&!loaded){loaded=true;void lazy();}});}}
 await stat();}else await Promise.all([stat(),list(),history()]);
}
