// Read-only reconciliation. Never interpret planned_at or an empty Metricool calendar as Meta confirmation.
export function schedulePanel({el,item,call}){
 const box=el("section",{class:"workspace-card",id:"publishing-v43"},el("h3",{text:"Trạng thái xuất bản Facebook"}));
 const result=el("p",{class:"hint",role:"status",text:"Chưa đối soát Meta. Thời gian dự kiến chỉ nằm trong PWA."});
 const button=el("button",{class:"btn btn-primary",type:"button",text:"Đối soát lịch Facebook",onclick:async()=>{
  button.disabled=true;result.textContent="Đang đọc lịch từ Meta…";
  try{
   const r=await call("schedule_diagnostics");
   if(r.verified!==true||!Array.isArray(r.items))throw Error("Meta chưa xác nhận kết quả.");
   const at=Date.parse(item.scheduled_at||""),same=r.items.filter(x=>{const ts=x.scheduled_publish_time;const time=typeof ts==="number"||/^\d+$/.test(String(ts))?Number(ts)*1000:Date.parse(ts);return Number.isFinite(at)&&Math.abs(time-at)<1000;});
   result.textContent=(same.length?"Meta có "+same.length+" bài cùng giờ; chưa xác nhận đúng nội dung/ảnh.":"Không tìm thấy bài cùng giờ trong danh sách Meta đã đọc.")+(r.has_more?" Danh sách chưa đầy đủ.":"")+" Không tự thay đổi trạng thái hoặc tạo lịch.";
  }catch(e){result.textContent="Chưa đối soát được: "+e.message;}
  finally{button.disabled=false;}
 }});
 box.append(el("p",{class:"hint",text:"Đã duyệt ≠ đã hẹn giờ. Chưa có chức năng gửi lịch tự động được nghiệm thu."}),button,result,el("a",{href:"https://business.facebook.com/latest/planner",target:"_blank",rel:"noopener noreferrer",text:"Mở lịch Meta Business Suite"}));
 return box;
}
