const LABEL={queued:"Đã đặt lịch",reserved:"Đang kiểm tra",sending:"Đang đăng",scheduled:"Đã hẹn giờ Facebook (lịch cũ)",uncertain:"Cần đối soát — không đăng lại",published:"Meta đã đăng · chưa xác minh công khai",cancel_requested:"Chờ hủy",canceling:"Đang hủy",cancelled:"Đã hủy",blocked:"Chưa gửi — bị chặn"};
const REASON={OWNER_STOP:"Owner đã dừng",META_COLLISION_OR_UNVERIFIED:"Có khả năng trùng hoặc chưa đọc đủ dữ liệu Meta",ACK_REQUIRED:"Chưa xác nhận tuân thủ",SCHEDULE_WINDOW:"Giờ đăng không còn hợp lệ",INVALID_IMAGES:"Ảnh không hợp lệ",IMAGE_UNVERIFIED:"Không đọc được ảnh",IMAGE_HASH_MISMATCH:"Mã kiểm tra ảnh không khớp",META_PERMISSION:"Thiếu quyền Meta",META_WRITE_UNCERTAIN:"Meta chưa xác nhận kết quả",WORKER_INTERRUPTED:"Worker bị gián đoạn",META_VERIFIED:"Meta xác nhận xuất bản; chưa xác minh công khai",OWNER_APPROVED_AND_QUEUED:"Owner đã duyệt và đưa vào hàng đợi"};
const routeName=p=>p==="buffer"?"Buffer":p==="meta"?"Meta":"Kênh chưa xác định";
const jobLabel=(state,provider)=>provider==="buffer"?({queued:"Đã duyệt · chờ chuyển lịch sang Buffer",reserved:"Đang kiểm tra trước khi chuyển lịch",sending:"Đang chuyển lịch sang Buffer",scheduled:"Buffer đã nhận lịch",published:"Buffer xác nhận đã đăng · chưa xác minh công khai"}[state]||LABEL[state]||state):LABEL[state]||state;
export function livePublishing({el,call,item=null,onRefresh=()=>{},onOpen=null}){
 const box=el("section",{class:"workspace-card publish-panel",id:item?"live-publish-item":"live-publish-v45"}),out=el("p",{class:"hint",role:"status",text:"Đang đọc hàng đợi…"}),list=el("div",{});let busy=false;
 const action=(text,fn)=>el("button",{type:"button",class:"btn btn-sm "+(/hủy|Dừng gửi/i.test(text)?"btn-outline-danger":/Bật|Xác nhận đưa/i.test(text)?"btn-primary":"btn-ghost"),text,onclick:()=>run(fn)});
 async function run(fn){if(busy)return;busy=true;box.querySelectorAll("button").forEach(b=>b.disabled=true);try{await fn()}catch(e){out.textContent=e.message}finally{busy=false;box.querySelectorAll("button").forEach(b=>b.disabled=false)}}
 async function load(){
 const r=await call("status",item?{content_id:item.id}:{});if(typeof r.settings?.auto_enabled!=="boolean"||!Array.isArray(r.items))throw Error("Chưa đọc được trạng thái xuất bản.");
 const enabled=r.settings.auto_enabled,internal=r.scheduler_mode==="internal_v1",route=r.active_provider,buffer=route==="buffer";
 const readableReason=reason=>REASON[String(reason||"").replace(/^INTERNAL_/,"")]||({"INTERNAL_QUEUE":"Đã vào hàng đợi đăng tự động","INTERNAL_RESCHEDULED":"Đã cập nhật lịch và hàng đợi","INTERNAL_APPROVED_AND_QUEUED":"Đã duyệt và đặt lịch"}[reason])||reason;
 const state=el("p",{class:"publish-state "+(enabled?"publish-on":"publish-off"),text:"Tự động xuất bản: "+(enabled?"BẬT":"TẮT")+" · Kênh nhận lịch mới: "+routeName(route)+" · Worker: "+(r.settings.last_tick?new Date(r.settings.last_tick).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}):"Chưa chạy")});
 const controls=[];
 if(!item)controls.push(action(enabled?"Dừng gửi bài mới":"Bật đăng tự động",async()=>{if(!confirm(enabled?"Dừng gửi bài mới? Các bài đã được kênh nhận lịch vẫn có thể đăng, phải hủy riêng.":"Bật đăng tự động? Chỉ bài đã duyệt và có tác vụ hợp lệ mới được đăng. Không tự đăng lại bài cũ."))return;await call("set_enabled",{enabled:!enabled,confirm:true});await load();}));
 const jobs=r.items.filter(j=>!item||j.content_id===item.id);
 const gaps=(Array.isArray(r.unqueued)?r.unqueued:[]).filter(x=>!item||x.id===item.id);
 const warnings=gaps.map(x=>{
 const valid=Date.parse(x.scheduled_at)>Date.now()+(buffer?21*60000:0),recover=async(now=false)=>{
  if(buffer&&(now||Date.parse(x.scheduled_at)<Date.now()+21*60000))throw Error("Buffer cần giờ đăng cách hiện tại ít nhất 21 phút.");
  if(!internal)throw Error("Máy chủ chưa hỗ trợ Scheduler nội bộ. Không gửi lại.");
  if(!Number.isFinite(Date.parse(item?.updated_at))||Date.parse(item.updated_at)!==Date.parse(x.updated_at))throw Error("Bài đã thay đổi. Tải lại trước khi đặt lịch.");
  if(!confirm(now?"Đăng bài này ngay khi Scheduler xử lý? Xác nhận bài chưa đăng và chưa có lịch ở kênh khác.":"Đặt lịch đăng tự động? Xác nhận nội dung, ảnh và chưa có lịch ở kênh khác."))return;
  const note=prompt("Ghi lý do xác nhận lại nội dung, ảnh và tuân thủ (tối thiểu 10 ký tự nếu WARNING):","");
  if(note===null)return;
  await call("queue_approved",{id:x.id,expected_updated_at:x.updated_at,note:note.trim(),acknowledge_override:true,confirm:true,publish_now:now});await load();onRefresh();
 };
 return el("article",{class:"workspace-card publish-job"},el("strong",{text:x.title||"Bài viết"}),el("p",{class:"alert alert-error",text:valid?"Đã duyệt — chưa vào hàng đợi đăng":buffer?"Cần chọn giờ đăng cách hiện tại ít nhất 21 phút.":"Quá giờ — chưa vào hàng đợi; không tự đăng lại."}),el("p",{class:"hint",text:"Giờ đăng: "+new Date(x.scheduled_at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})}),!item&&onOpen?action("Mở bài",()=>onOpen(x.id)):enabled&&internal?[valid?action("Đặt lịch",()=>recover(false)):null,buffer?null:action("Đăng ngay",()=>recover(true))]:el("p",{class:"hint",text:!enabled?"Đăng tự động đang tắt.":"Máy chủ chưa hỗ trợ Scheduler nội bộ."}));
 });
 list.replaceChildren(el("div",{class:"publish-controls"},state,...controls),...warnings,...(jobs.length?jobs.map(j=>{
 const buttons=[];
 if(["queued","scheduled"].includes(j.state))buttons.push(action("Yêu cầu hủy",async()=>{if(!confirm("Hủy lịch của bài này? Chỉ xác nhận đã hủy sau khi "+routeName(j.provider)+" phản hồi; không xóa bài đã đăng."))return;await call("cancel",{id:j.id,revision:j.revision,confirm:true});await load();}));
 if(["uncertain","scheduled"].includes(j.state))buttons.push(action("Yêu cầu đối soát",async()=>{await call("sync",{id:j.id,revision:j.revision,confirm:true});await load();out.textContent="Đã yêu cầu đối soát. Chưa có kết quả mới.";}));
 const log=el("div",{class:"hint"});
 buttons.push(action("Nhật ký",async()=>{const r=await call("history",{id:j.id});log.replaceChildren(...r.items.map(e=>el("p",{text:jobLabel(e.state,j.provider)+": "+readableReason(e.reason)})));}));
 return el("article",{class:"workspace-card publish-job"},el("strong",{text:j.title||"Bài viết"}),el("p",{class:"publish-job-state state-"+j.state,text:jobLabel(j.state,j.provider)+" · "+routeName(j.provider)}),j.state==="published"?el("p",{class:"hint",text:"Chưa có bằng chứng xem được từ tài khoản không quản trị. Không đăng lại khi chưa đối soát."}):null,el("p",{class:"hint",text:"Giờ dự kiến: "+new Date(j.scheduled_at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})+" · Lượt gửi: "+j.attempts}),j.reason!=null&&!/^(?:null|undefined|\s*)$/i.test(String(j.reason).trim())?el("p",{class:"hint",text:readableReason(j.reason)}):null,j.remote_id!=null&&!/^(?:null|undefined|\s*)$/i.test(String(j.remote_id).trim())?el("p",{class:"publish-id",text:"Mã bài "+routeName(j.provider)+": "+j.remote_id}):null,j.permalink&&/^https:\/\/(?:www\.|m\.)?facebook\.com\//.test(j.permalink)?el("a",{href:j.permalink,target:"_blank",rel:"noopener noreferrer",text:"Mở bài để kiểm tra hiển thị"}):null,el("div",{class:"care-actions publish-actions"},buttons),log);
 }):[el("p",{class:"hint",text:gaps.length?"Chưa có tác vụ đăng cho các bài cảnh báo.":"Chưa có giao dịch xuất bản thật."})]));
 out.textContent=buffer?(enabled?"Buffer nhận lịch trước giờ đăng. Chỉ coi lịch đã được nhận khi có trạng thái Buffer đã nhận lịch. Lịch Meta cũ vẫn cần đối soát hoặc hủy riêng.":"Đã dừng chuyển bài mới. Các lịch Buffer đã nhận vẫn có thể đăng; muốn dừng phải yêu cầu hủy riêng."):route==="meta"?"Buffer chưa được kích hoạt. Lịch mới hiện dùng Meta; lịch cũ vẫn cần đối soát hoặc hủy riêng.":"Chưa xác nhận được kênh nhận lịch mới. Kiểm tra trạng thái máy chủ.";
 }
 box.append(el("div",{class:"publish-heading"},el("h3",{text:"Quản lý đăng tự động"}),action("Tải lại trạng thái",async()=>{await load();onRefresh();})),out,list);void run(load);return box;
}
