import {QA_FIELDS,canonicalQa,vnToday} from "./v51-qa-policy.js";
import {fold} from "./v51-tools.js";
export function previewQaPanel({el,item,call,onChanged,canRecord}){
 const q=item.metadata?.preview_qa??null,allowed=canRecord&&["draft","rejected","pending_approval"].includes(item.status);
 const result=el("p",{class:q?.day===vnToday()&&q?.overall==="PASS"?"note note-PASS":"note note-WARNING",text:q?"Biên bản thủ công: "+q.overall+" · "+q.day+" · không phải kết luận AI/Meta.": "Chưa có biên bản QA theo V1.3 cho phiên bản này."});
 const root=el("section",{class:"workspace-card",id:"v51-qa"},el("h3",{text:"QA V1.3 · Preview"}),result);
 if(q?.checks)root.append(fold(el,"Xem biên bản đã lưu",el("div",{},...q.checks.map(x=>el("p",{text:x.id+" · "+x.status+" — "+x.evidence})),el("p",{class:"sources",text:Object.values(q.sources??{}).filter(Boolean).join("\n")}))));
 if(!allowed)return root;
 const mode=el("select",{"aria-label":"Hình thức QA"},el("option",{value:"organic",text:"Bài tự nhiên"}),el("option",{value:"paid",text:"Quảng cáo / boost"}));mode.value=q?.mode??"organic";
 const fields={};for(const [key,label] of [["bank","Nguồn TPBank chính thức"],["community","Meta Community Standards"],["distribution","Meta Distribution / Recommendation"],["ads","Meta Advertising Standards"]])fields[key]=el("input",{type:"url","aria-label":label,placeholder:label,maxlength:500,value:q?.sources?.[key]??""});
 const list=QA_FIELDS.map(([id,label])=>{
  const prior=q?.checks?.find(x=>x.id===id);
  const select=el("select",{"aria-label":id+" kết quả"},...["WARNING","PASS","FAIL","NA"].map(x=>el("option",{value:x,text:x==="NA"?"Không áp dụng":x})));select.value=prior?.status??"WARNING";
  const evidence=el("textarea",{"aria-label":id+" bằng chứng",placeholder:"Bằng chứng / lý do, tối đa 350 ký tự",maxlength:350,rows:2});evidence.value=prior?.evidence??"";
  return {id,select,evidence,node:el("div",{class:"v51-qa-row"},el("strong",{text:id+" · "+label}),select,evidence)};
 });
 const confirm=el("input",{type:"checkbox",id:"v51-qa-confirm"}),status=el("p",{role:"status",class:"hint"});
 const save=el("button",{type:"button",class:"btn btn-primary",text:"Lưu biên bản QA thủ công",onclick:async()=>{
  if(save.disabled)return;
  const evidence={confirm_reviewed:confirm.checked,mode:mode.value,sources:Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value])),checks:list.map(x=>({id:x.id,status:x.select.value,evidence:x.evidence.value}))};
  try{canonicalQa(evidence,item);}catch{status.textContent="Cần đủ 12 mục có bằng chứng, URL TPBank/Meta cụ thể và xác nhận kiểm tra. Không áp dụng chỉ ở mục phù hợp.";return;}
  save.disabled=true;
  try{const r=await call("qa_record",{id:item.id,expected_updated_at:item.updated_at,evidence});if(!r.item?.id)throw Error("Chưa xác nhận lưu.");if(root.isConnected)await onChanged(r.item);}
  catch(e){if(root.isConnected)status.textContent=e.message;}finally{save.disabled=false;}
 }});
 const json=el("textarea",{rows:3,maxlength:12000,"aria-label":"JSON biên bản QA",placeholder:"Có thể dán JSON QA từ ChatGPT (chưa được xác nhận)."});
 const importBtn=el("button",{type:"button",class:"btn btn-ghost",text:"Điền từ JSON QA",onclick:()=>{
  try{const parsed=JSON.parse(json.value),value=canonicalQa({...parsed,confirm_reviewed:true},item);mode.value=value.mode;for(const [k,v] of Object.entries(value.sources))fields[k].value=v;for(const x of list){const c=value.checks.find(c=>c.id===x.id);x.select.value=c.status;x.evidence.value=c.evidence;}confirm.checked=false;status.textContent="Đã điền dữ liệu, chưa xác minh. Người có quyền cần đối chiếu và xác nhận.";}catch{status.textContent="JSON QA không hợp lệ hoặc thiếu bằng chứng.";}
 }});
 const guide=el("button",{type:"button",class:"btn btn-ghost",text:"Sao chép cấu trúc QA cho ChatGPT",onclick:async()=>{const s="Đánh giá theo TPBANK MARKETING STUDIO V1.3. Trả JSON riêng: "+JSON.stringify({mode:"organic",sources:{bank:"URL TPBank",community:"URL Meta Community Standards",distribution:"URL Meta Distribution",ads:"URL Ads nếu paid"},checks:QA_FIELDS.map(([id,label])=>({id,status:"WARNING",evidence:label+" — ghi bằng chứng thực tế hoặc giới hạn"}))})+". Không bịa nguồn, không PASS khi thiếu bằng chứng; không tự duyệt hoặc đăng.";try{await navigator.clipboard.writeText(s);status.textContent="Đã sao chép cấu trúc QA.";}catch{json.value=s;status.textContent="Sao chép cấu trúc trong ô.";}}});
 root.append(fold(el,"Ghi / nhập biên bản kiểm tra",el("div",{},el("p",{class:"note note-WARNING",text:"Chỉ người có quyền xác nhận sau khi thực sự kiểm tra chính sách và toàn bộ nội dung. JSON AI chỉ điền biểu mẫu, không tự cấp PASS. Biên bản gắn phiên bản và ngày Việt Nam; sửa nội dung/lịch/ảnh phải kiểm tra lại."}),guide,json,importBtn,mode,...Object.values(fields),...list.map(x=>x.node),el("label",{class:"ack",for:"v51-qa-confirm"},confirm," Tôi đã trực tiếp đối chiếu đầy đủ các nguồn và bằng chứng này."),save,status)));
 return root;
}
