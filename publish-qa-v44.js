const LABEL={draft:"Bản nháp QA",sending:"Đang gửi lịch QA",scheduled:"Đã hẹn giờ mô phỏng",uncertain:"Cần đối soát",published:"Đã đăng mô phỏng",canceling:"Đang hủy",cancelled:"Đã hủy mô phỏng",blocked:"Bị từ chối"};
export function publishingLab({el,call}){
 const box=el("section",{class:"workspace-card",id:"publish-qa-v44"});
 const out=el("div",{id:"qa-publish-status",role:"status",class:"hint",text:"Đọc trạng thái kiểm thử."});
 const list=el("div",{id:"qa-publish-list"});let busy=false,items=[];
 const scenario=el("select",{id:"qa-publish-scenario","aria-label":"Kịch bản Meta mô phỏng"},el("option",{value:"normal",text:"Bình thường"}),el("option",{value:"lost_response",text:"Meta nhận nhưng mất phản hồi"}),el("option",{value:"rejected",text:"Meta từ chối"}));
 const validate=r=>{if(r?.mode!=="synthetic_qa_only"||r.live_enabled!==false||r.real_meta_writes!==0)throw Error("Không phải phản hồi QA.");return r;};
 const message=async(fn)=>{if(busy)return;busy=true;for(const b of box.querySelectorAll("button"))b.disabled=true;try{await fn();}catch(e){out.textContent=e.message;}finally{busy=false;for(const b of box.querySelectorAll("button"))b.disabled=false;}};
 const reload=async()=>{const r=validate(await call("list"));items=Array.isArray(r.items)?r.items:[];draw();};
 const btn=(text,action,id)=>el("button",{class:"btn btn-ghost",type:"button",id,text,onclick:()=>message(action)});
 const perform=(item,action)=>async()=>{const r=validate(await call(action,{id:item.id,revision:item.revision,confirm:true}));out.textContent=action==="advance"?"Đã giả lập đến giờ. Nhấn Đồng bộ để đọc kết quả.":LABEL[r.item?.state]||"Đã xử lý QA";await reload();};
 function draw(){
 list.replaceChildren(...(items.length?items.map(item=>{
 const buttons=[],suffix=item.id;
 if(item.state==="draft")buttons.push(btn("Duyệt và tự đặt lịch QA",perform(item,"approve"),"qa-approve-"+suffix));
 if(item.state==="scheduled")buttons.push(btn("Giả lập đến giờ đăng",perform(item,"advance"),"qa-advance-"+suffix),btn("Hủy lịch QA",perform(item,"cancel"),"qa-cancel-"+suffix));
 if(["scheduled","sending","canceling","uncertain"].includes(item.state))buttons.push(btn("Đồng bộ từ Meta mô phỏng",perform(item,"sync"),"qa-sync-"+suffix));
 const hist=el("div",{class:"hint"});
 buttons.push(btn("Nhật ký QA",async()=>{const r=validate(await call("history",{id:item.id}));hist.replaceChildren(...r.items.map(e=>el("p",{text:LABEL[e.state]+": "+e.detail})));},"qa-history-"+suffix));
 return el("article",{class:"workspace-row","data-qa-id":item.id},el("div",{class:"workspace-grow"},el("strong",{text:LABEL[item.state]||item.state}),el("p",{class:"hint",text:"Lịch thử: "+new Date(item.scheduled_at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})+" · Số lượt gửi: "+item.attempts}),el("p",{class:"hint",text:item.remote_id||"Chưa có mã mô phỏng"}),item.reason!=null&&!/^(?:null|undefined|\s*)$/i.test(String(item.reason).trim())?el("p",{class:"hint",text:item.reason}):null,el("div",{class:"row"},buttons),hist));
 }):[el("p",{class:"hint",text:"Chưa có bài kiểm thử."})]));
 }
 box.append(el("h3",{text:"V4.4 · Phòng thử nghiệm xuất bản tự động"}),el("p",{class:"hint",text:"DỮ LIỆU GIẢ LẬP. Chỉ tạo bài QA trong kho riêng. Không gửi Facebook, không thay đổi bài thật."}),scenario,el("div",{class:"row"},btn("Tạo bản nháp QA",async()=>{validate(await call("create",{scenario:scenario.value,confirm:true}));out.textContent="Đã tạo bài QA.";await reload();},"qa-create"),btn("Tải lại QA",reload,"qa-reload")),out,list);
 void message(reload);
 return box;
}
