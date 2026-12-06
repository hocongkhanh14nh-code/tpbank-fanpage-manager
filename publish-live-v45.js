const LABEL={queued:"Chờ gửi Meta",reserved:"Đang kiểm tra",sending:"Đang gửi Meta",scheduled:"Đã hẹn giờ thật",uncertain:"Cần đối soát — không gửi lại",published:"Meta xác nhận đã đăng",cancel_requested:"Chờ hủy",canceling:"Đang hủy",cancelled:"Đã hủy",blocked:"Chưa gửi — bị chặn"};
const REASON={OWNER_STOP:"Owner đã dừng",META_COLLISION_OR_UNVERIFIED:"Có khả năng trùng hoặc chưa đọc đủ dữ liệu Meta",ACK_REQUIRED:"Chưa xác nhận tuân thủ",SCHEDULE_WINDOW:"Giờ đăng không còn hợp lệ",INVALID_IMAGES:"Ảnh không hợp lệ",IMAGE_UNVERIFIED:"Không đọc được ảnh",IMAGE_HASH_MISMATCH:"Mã kiểm tra ảnh không khớp",META_PERMISSION:"Thiếu quyền Meta",META_WRITE_UNCERTAIN:"Meta chưa xác nhận kết quả",WORKER_INTERRUPTED:"Worker bị gián đoạn",META_VERIFIED:"Meta xác nhận",OWNER_APPROVED_AND_QUEUED:"Owner đã duyệt và đưa vào hàng đợi"};
export function livePublishing({el,call,item=null,onRefresh=()=>{}}){
 const box=el("section",{class:"workspace-card",id:item?"live-publish-item":"live-publish-v45"}),out=el("p",{class:"hint",role:"status",text:"Đang đọc hàng đợi…"}),list=el("div",{});let busy=false;
 const action=(text,fn)=>el("button",{type:"button",class:"btn btn-ghost",text,onclick:()=>run(fn)});
 async function run(fn){if(busy)return;busy=true;box.querySelectorAll("button").forEach(b=>b.disabled=true);try{await fn()}catch(e){out.textContent=e.message}finally{busy=false;box.querySelectorAll("button").forEach(b=>b.disabled=false)}}
 async function load(){
 const r=await call("status");if(typeof r.settings?.auto_enabled!=="boolean"||!Array.isArray(r.items))throw Error("Chưa đọc được trạng thái xuất bản.");
 const enabled=r.settings.auto_enabled;
 const state=el("p",{text:"Tự động xuất bản: "+(enabled?"BẬT":"TẮT")+" · Worker: "+(r.settings.last_tick?new Date(r.settings.last_tick).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}):"Chưa chạy")});
 const controls=[];
 if(!item)controls.push(action(enabled?"Dừng gửi bài mới":"Bật tự động đặt lịch",async()=>{if(!confirm(enabled?"Dừng gửi bài mới? Các bài Meta đã nhận lịch vẫn có thể đăng, phải hủy riêng.":"Bật đặt lịch thật? Chỉ bài mới được Owner chọn Duyệt & tự đặt lịch mới vào hàng đợi. Không đăng lại bài cũ. Không lên lịch cùng bài qua Metricool/Meta Business Suite."))return;await call("set_enabled",{enabled:!enabled,confirm:true});await load();}));
 const jobs=r.items.filter(j=>!item||j.content_id===item.id);
 list.replaceChildren(state,...controls,...(jobs.length?jobs.map(j=>{
 const buttons=[];
 if(["queued","scheduled"].includes(j.state))buttons.push(action("Yêu cầu hủy",async()=>{if(!confirm("Hủy lịch của bài này? Chỉ xác nhận đã hủy sau khi Meta phản hồi; không xóa bài đã đăng."))return;await call("cancel",{id:j.id,revision:j.revision,confirm:true});await load();}));
 if(["uncertain","scheduled"].includes(j.state))buttons.push(action("Yêu cầu đối soát",async()=>{await call("sync",{id:j.id,revision:j.revision,confirm:true});await load();out.textContent="Đã yêu cầu đối soát. Chưa có kết quả mới.";}));
 const log=el("div",{class:"hint"});
 buttons.push(action("Nhật ký",async()=>{const r=await call("history",{id:j.id});log.replaceChildren(...r.items.map(e=>el("p",{text:LABEL[e.state]+": "+(REASON[e.reason]||e.reason)})));}));
 return el("article",{class:"workspace-card"},el("strong",{text:j.title||"Bài viết"}),el("p",{text:LABEL[j.state]||j.state}),el("p",{class:"hint",text:"Giờ dự kiến: "+new Date(j.scheduled_at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})+" · Lượt gửi: "+j.attempts}),j.reason!=null&&!/^(?:null|undefined|\s*)$/i.test(String(j.reason).trim())?el("p",{class:"hint",text:REASON[j.reason]||j.reason}):null,j.remote_id!=null&&!/^(?:null|undefined|\s*)$/i.test(String(j.remote_id).trim())?el("p",{text:"Mã Meta: "+j.remote_id}):null,j.permalink&&/^https:\/\/(?:www\.|m\.)?facebook\.com\//.test(j.permalink)?el("a",{href:j.permalink,target:"_blank",rel:"noopener noreferrer",text:"Xem bài đã đăng"}):null,el("div",{class:"row"},buttons),log);
 }):[el("p",{class:"hint",text:"Chưa có giao dịch xuất bản thật."})]));
 out.textContent="Chỉ ghi nhận đã hẹn giờ/đã đăng sau xác minh Meta. Hàng đợi không cần mở PWA. Dừng gửi không hủy lịch đã có.";
 }
 box.append(el("h3",{text:"V4.5 · Xuất bản tự động Facebook"}),out,action("Tải lại trạng thái",async()=>{await load();onRefresh();}),list);void run(load);return box;
}
