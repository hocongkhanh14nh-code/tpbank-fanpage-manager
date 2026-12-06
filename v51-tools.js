// V5.1 preview only. Local advisory, not a compliance verdict or approval gate.
export function timeValue(v){const x=typeof v==="string"&&v?Date.parse(v):NaN;return Number.isFinite(x)?x:null;}

export function orderDrafts(items){
 const drafts=items.filter(x=>x.status==="draft").sort((a,b)=>{
  const x=timeValue(a.scheduled_at),y=timeValue(b.scheduled_at);
  if(x!==null&&y!==null&&x!==y)return x-y;
  if(x!==null&&y===null)return -1;
  if(x===null&&y!==null)return 1;
  return (timeValue(b.created_at)??0)-(timeValue(a.created_at)??0)||String(a.id).localeCompare(String(b.id));
 });
 let n=0;return items.map(x=>x.status==="draft"?drafts[n++]:x);
}
export function vnDay(ms){const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;}

export function planRows(items,now=Date.now()){const start=vnDay(now),end=vnDay(now+29*86400000);return items.filter(x=>x.status!=="archived"&&timeValue(x.scheduled_at)!==null&&vnDay(timeValue(x.scheduled_at))>=start&&vnDay(timeValue(x.scheduled_at))<=end).sort((a,b)=>timeValue(a.scheduled_at)-timeValue(b.scheduled_at)||String(a.id).localeCompare(String(b.id)));}

export function fold(el,label,child){return el("details",{class:"v51-fold"},el("summary",{text:label}),child);}

export function draftScheduleLabel(item,now=Date.now()){const t=timeValue(item.scheduled_at);return item.status==="draft"?(t===null?"Chưa có lịch đăng":t<now?"Quá hạn":""):"";}

export function contextualRisk(input,mode="organic"){const text=String(input??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase();const rules=[{label:"Cam kết cấp tín dụng tuyệt đối",re:/bao duyet|duyet 100%|cam ket (?:duyet|giai ngan)|chac chan (?:duyet|giai ngan)|khong can tham dinh/g,fix:"Nêu điều kiện và quy trình xét duyệt, không cam kết kết quả."},{label:"Yêu cầu cung cấp thông tin nhạy cảm",re:/(?:gui|comment|binh luan|de lai|cung cap|chia se).{0,38}(?:otp|mat khau|cccd|so tai khoan|so the|cvv)/g,fix:"Không yêu cầu mã bảo mật hoặc giấy tờ qua bình luận, tin nhắn."},{label:"Thông tin sản phẩm cần xác minh",re:/lai suat|mien phi|phi dich vu|0%|uu dai|hoan tien/g,fix:"Đối chiếu điều kiện và ngày hiệu lực từ nguồn TPBank chính thức."},{label:"Dấu hiệu câu kéo tương tác",re:/(?:like|share|chia se|tag|binh luan|comment).{0,35}(?:de nhan|nhan qua|bat buoc)/g,fix:"Dùng lời mời tìm hiểu tự nhiên, không ép tương tác."}];const results=[];for(const sentence of text.split(/[.!?;\n]+/)){for(let i=0;i<rules.length;i++){const r=rules[i];r.re.lastIndex=0;for(const m of sentence.matchAll(r.re)){const prefix=sentence.slice(0,m.index);const neg=/(?:khong|dung|tranh|tuyet doi khong|canh giac|than trong|canh bao|khong nen|khong duoc|lua dao|gia mao|loi moi).{0,55}$/.test(prefix);const context=i<2&&neg;results.push({level:context?"REVIEW":i<2?"HIGH":"REVIEW",label:context?"Ngữ cảnh cảnh báo — cần đọc lại":r.label,excerpt:m[0],fix:context?"Kiểm tra câu đầy đủ để phân biệt cảnh báo với chào mời.":r.fix});}}}if(mode==="paid")results.push({level:"REVIEW",label:"Quảng cáo trả phí cần kiểm tra riêng",excerpt:"",fix:"Xác minh danh mục quảng cáo, thị trường, đối tượng và trang đích."});return results;}

export function liveRiskPanel(el,title,body,tags=[]){const mode=el("select",{"aria-label":"Loại nội dung"},el("option",{value:"organic",text:"Bài tự nhiên"}),el("option",{value:"paid",text:"Quảng cáo trả phí"})),status=el("div",{role:"status","aria-live":"polite"}),section=el("section",{class:"v51-risk"},el("h3",{text:"Rà soát nội dung khi chỉnh sửa"}),mode,status);let timer=0,seq=0;function draw(){const revision=++seq;clearTimeout(timer);status.replaceChildren(el("p",{class:"note note-NONE",text:"Đang rà soát văn bản…"}));timer=setTimeout(()=>{if(revision!==seq||!section.isConnected)return;const risks=contextualRisk([title.value,body.value,...tags].join("\n"),mode.value);status.replaceChildren(...(risks.length?risks.map(r=>el("div",{class:r.level==="HIGH"?"alert alert-error":"note note-WARNING"},el("strong",{text:r.label}),el("p",{text:r.excerpt}),el("small",{text:r.fix}))):[el("p",{class:"note note-NONE",text:"Chưa phát hiện mẫu rủi ro văn bản. Chưa xác minh đầy đủ."})]),el("p",{class:"hint",text:"Rà soát cục bộ, chưa kiểm tra AI, ảnh, video, trang đích và hiệu lực chính sách. Không phải PASS."}),el("a",{href:"https://business-auth.facebook.com/business/learn/lessons/advertising-standards-best-practices",target:"_blank",rel:"noopener noreferrer",text:"Nguồn tham khảo Meta"}));},350);}title.addEventListener("input",draw);body.addEventListener("input",draw);mode.addEventListener("change",draw);queueMicrotask(draw);return section;}
