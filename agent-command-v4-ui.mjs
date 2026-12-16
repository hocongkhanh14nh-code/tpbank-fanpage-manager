import {interpret,LABELS} from "./agent-command-v4-policy.mjs";
import {renderDraftPoster} from "./director-v4-poster.mjs";
import {summarizeMetaReport} from "./director-v4-meta.mjs";
const goalLabels={research:"Nghiên cứu xu hướng",engagement:"Đo tương tác",calendar:"Lịch nội dung",caption:"Caption",poster:"Brief poster",schedule:"Giờ đăng đề xuất",care:"Chăm sóc KH",sales:"Bán hàng",incident:"Kỹ thuật",audit:"Kiểm toán"};
const states={queued:"Đã xếp hàng",pending_review:"Chờ Owner rà soát",accepted:"Đã xác nhận nội bộ",cancelled:"Đã hủy"};
export function directorV4Panel(el,request=null,openDraft=null,readMeta=null){
 const input=el("textarea",{"aria-label":"Yêu cầu AI Director V4",maxlength:1600,rows:5,placeholder:"Nhập mục tiêu công việc công khai, thời hạn và kết quả mong muốn.",style:"width:100%;box-sizing:border-box;max-width:100%;font-size:16px;resize:vertical"});
 const out=el("div",{role:"status","aria-live":"polite"}),history=el("div",{}),notice=el("p",{role:"status","aria-live":"polite"});
 const button=(text,onclick,primary=false)=>el("button",{type:"button",class:primary?"btn btn-primary":"btn btn-ghost",style:"min-height:44px;white-space:normal;max-width:100%",text,onclick});
 let parsed=null,busy=false,pending=null,enabled=false;
 const submit=button("Giao nhiệm vụ nội bộ",()=>run("prepare"),true);submit.disabled=true;
 const refresh=button("Tải nhiệm vụ",()=>run("list"));
 const metaOut=el("div",{role:"status","aria-live":"polite"});
 let metaBusy=false;
 const metaRead=button("Đọc thống kê Facebook",async()=>{
  if(metaBusy||busy||typeof readMeta!=="function")return;
  metaBusy=true;metaRead.disabled=true;metaOut.textContent="Đang đọc báo cáo…";
  try{const result=summarizeMetaReport(await readMeta());if(!result)throw Error("Không xác minh được báo cáo đúng Fanpage.");
   const number=n=>n===null?"Chưa có dữ liệu":n.toLocaleString("vi-VN");
   metaOut.replaceChildren(el("p",{text:"Meta · "+result.from+" – "+result.to}),
    el("p",{text:"Bài feed đọc được: "+number(result.feedRows)+(result.feedComplete?"":" (chưa đầy đủ)")}),
    el("p",{text:"Tương tác: "+number(result.engagement)+" · "+result.days+" ngày có dữ liệu"}),
    el("p",{text:"Hai nhóm 7 ngày liên tiếp: "+number(result.prior)+" → "+number(result.recent)+(result.change===null?"":" · "+result.change+"%")}),
    el("p",{class:"hint",text:"Chưa có reach. Đây là dữ liệu Meta đọc trong phiên, không phải Metricool, không phải xu hướng toàn thị trường; không gửi sang Groq."}));
  }catch(e){metaOut.textContent=e?.message||"Không đọc được thống kê.";}
  finally{metaBusy=false;metaRead.disabled=false;}
 });
 metaRead.disabled=typeof readMeta!=="function";
 const metaBox=el("details",{class:"workspace-card"},el("summary",{text:"AI Analyst · Dữ liệu Meta"}),metaRead,metaOut);

 const snapshotInput=el("textarea",{"aria-label":"Số liệu Metricool tổng hợp",maxlength:1900,rows:3,placeholder:"JSON tổng hợp (không chứa ID, tên khách hàng, token)",style:"width:100%;box-sizing:border-box;font-size:16px"});
 const importButton=button("Lưu số liệu tham khảo",async()=>{
  if(busy||!request)return;
  let b;try{b=JSON.parse(snapshotInput.value);}catch{notice.textContent="JSON không hợp lệ.";return;}
  if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).sort().join(",")!=="feedPosts,from,hours,interactions,observedAt,reachSum,timingFrom,timingTo,to"){notice.textContent="Chỉ chấp nhận cấu trúc tổng hợp đã quy định.";return;}
  // Construct a numeric/date-only envelope, never forward arbitrary JSON fields.
  const date=/^\d{4}-\d{2}-\d{2}$/;
  const stamp=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
  if(!["from","to","timingFrom","timingTo"].every(k=>typeof b[k]==="string"&&date.test(b[k]))||typeof b.observedAt!=="string"||!stamp.test(b.observedAt)||!["feedPosts","reachSum","interactions"].every(k=>Number.isSafeInteger(b[k])&&b[k]>=0)||!Array.isArray(b.hours)||b.hours.length>7||!b.hours.every(h=>h&&Object.keys(h).sort().join(",")==="day,hour,score"&&["day","hour","score"].every(k=>Number.isSafeInteger(h[k])&&h[k]>=0))){notice.textContent="Chỉ chấp nhận số nguyên, ngày và giờ theo cấu trúc.";return;}
  busy=true;draw();
  try{const r=check(await request("import_analytics",{brief:b,confirm:true}));if(r.imported!==true||r.provenance!=="owner_import_not_live")throw Error("Chưa xác nhận lưu.");snapshotInput.value="";notice.textContent="Đã lưu snapshot tham khảo. Nhiệm vụ mới sẽ dùng số liệu còn hiệu lực.";}
  catch(e){notice.textContent=e?.message||"Không lưu được.";}finally{busy=false;draw();}
 });
 const evidenceBox=el("details",{class:"workspace-card"},el("summary",{text:"Dữ liệu Metricool tham khảo (tùy chọn)"}),el("p",{class:"hint",text:"Chỉ nhập snapshot tổng hợp từ chính Fanpage, không phải kết nối trực tiếp. Dữ liệu hết hạn sau 7 ngày. Giờ đăng chỉ là tham khảo."}),snapshotInput,importButton);

 input.addEventListener("input",()=>{if(!busy&&!pending){parsed=null;out.replaceChildren();draw();}});
 const analyze=button("Phân tích & phân công",()=>{
  if(busy||pending)return;
  parsed=interpret(input.value);out.replaceChildren();
  if(parsed.status!=="plan"){
   const reasons={invalid:"Nhập yêu cầu từ 1 đến 1.600 ký tự.",sensitive:"Không nhập URL, mã truy cập hoặc dữ liệu cá nhân.",restricted:"Yêu cầu có thao tác hoặc dữ liệu bị giới hạn.",multiple_dates:"Chỉ định một ngày bắt đầu và số ngày.",invalid_date:"Ngày bắt đầu không hợp lệ.",multiple_duration:"Chỉ định một khoảng thời gian.",duration:"Thời lượng từ 1 đến 30 ngày.",unknown_number:"Có số liệu chưa xác định được mục đích. Dùng ngày bắt đầu hoặc số ngày.",date_range:"Ngày bắt đầu phải trong 366 ngày tới.",unknown:"Hãy nêu kết quả công việc mong muốn."};
   out.textContent=reasons[parsed.reason]||"Chưa hiểu mục tiêu.";draw();return;
  }
  const b=parsed.brief;
  out.append(el("p",{text:"Bắt đầu "+b.startDate+" · "+b.days+" ngày"+(parsed.inferredDays?" (mặc định, có thể sửa yêu cầu)":"")}),
   el("p",{text:"Mục tiêu: "+b.goals.map(g=>goalLabels[g]).join(" · ")}),
   el("p",{text:"Phân công đề xuất: "+parsed.roles.map(r=>LABELS[r]).join(" → ")}),
   el("p",{class:"hint",text:"Bản V4 phân tuyến theo quy tắc, chưa phải mô hình AI ngữ nghĩa. Chỉ dữ liệu mục tiêu đã chuẩn hóa được lưu. Nghiên cứu web, poster thật và đăng bài chưa tự thực hiện."}));
  if(!request)out.append(el("p",{text:"Chưa có quyền Owner hoặc kết nối thực thi."}));
  draw();
 },true);
 function draw(){
  input.disabled=busy||!!pending;analyze.disabled=busy||!!pending;refresh.disabled=busy||!request;
  submit.disabled=busy||!request||(!pending&&(!parsed||parsed.status!=="plan"));
  snapshotInput.disabled=busy||!request;importButton.disabled=busy||!request;
  submit.textContent=pending?"Thử lại cùng mã nhiệm vụ":"Giao nhiệm vụ nội bộ";
 }
 function check(r){if(r?.scope!=="director_v4_internal"||r.sent!==false||r.dispatched!==false)throw Error("Chưa xác nhận chế độ an toàn.");return r;}
 function render(r){
  if(!Array.isArray(r.tasks))throw Error("Danh sách nhiệm vụ không hợp lệ.");
  enabled=r.enabled===true;
  if(pending&&r.tasks.some(t=>t.id===pending.id))pending=null;
  history.replaceChildren(...r.tasks.map(t=>{
   const card=el("section",{class:"workspace-card"},el("h4",{text:"Nhiệm vụ "+t.id.slice(0,8)}),el("p",{text:states[t.state]||"Chưa xác minh"}),el("p",{text:t.brief.startDate+" · "+t.brief.days+" ngày · "+t.brief.goals.map(g=>goalLabels[g]||g).join(", ")}));
   for(const a of t.result?.steps||[])card.append(el("p",{text:(LABELS[a.role]||a.role)+" · "+a.status+" — "+a.detail}));
   if(t.result?.aiState)card.append(el("p",{class:"hint",text:"Groq: "+(t.result.aiState==="review_required"?"Có bản nháp AI, chưa xác minh nguồn.":"Đã giữ khoản dự phòng; chưa đối soát. Không tự gọi lại.")}));
   if(t.state==="pending_review"&&enabled&&r.groqEnabled===true&&!t.result?.aiState&&t.brief.goals.some(g=>["calendar","caption","poster","engagement","research","schedule"].includes(g)))card.append(button("AI phát triển nội dung",()=>run("enrich",t.id),true));
   for(const idea of t.result?.aiDraft?.ideas||[]){
    const tile=el("div",{class:"workspace-card"},el("strong",{text:idea.headline}),el("p",{text:idea.caption}),el("p",{text:idea.posterBrief}));
    if(t.state==="accepted"&&enabled&&typeof openDraft==="function")tile.append(button("Mở nháp AI",()=>{if(!busy&&tile.isConnected)openDraft({title:idea.headline,body:idea.caption,tags:["TPBank","TPBankPhuQuoc"],source_notes:"Groq: ý tưởng công khai chưa kiểm chứng. Brief poster: "+idea.posterBrief,pillar:"",format:"organic"});}));
    const preview=el("div",{});
    tile.append(button("Tạo poster PNG nháp",async()=>{try{const data=await renderDraftPoster(idea.headline);if(!data||!tile.isConnected)return;preview.replaceChildren(el("img",{src:data,alt:"Poster nháp cần kiểm tra",style:"width:100%;height:auto;max-width:420px"}),el("a",{href:data,download:"director-poster-draft.png",text:"Lưu PNG nháp"}));}catch(e){preview.textContent=e?.message||"Không tạo được poster.";}}),preview);
    card.append(tile);
   }
   for(const day of t.result?.calendar||[]){
    const row=el("div",{class:"workspace-card"},el("p",{text:day.date+" · "+(day.time?day.time+" (tham khảo) · ":"")+day.topic+" · "+day.poster+" · "+day.caption}));
    if(t.state==="accepted"&&enabled&&typeof openDraft==="function"&&typeof day.topic==="string"&&day.topic.trim()&&day.topic.length<=200&&typeof day.caption==="string"&&day.caption.trim()&&day.caption.length<=8000){
     row.append(button("Mở nháp "+day.date,()=>{if(!busy&&row.isConnected)openDraft({title:day.topic,body:day.caption,tags:["TPBank","TPBankPhuQuoc"],source_notes:("Director V4: bản gợi ý theo quy tắc; chưa kiểm chứng nội dung, chưa có poster. Ngày đề xuất "+day.date+". Brief poster: "+String(day.poster||"").slice(0,400)).slice(0,1000),pillar:"",format:"organic"});}));
    }
    if(t.brief.goals.includes("poster")&&typeof day.topic==="string"){
     const preview=el("div",{});
     row.append(button("Tạo poster PNG nháp",async()=>{try{const data=await renderDraftPoster(day.topic);if(!data||!row.isConnected)return;preview.replaceChildren(el("img",{src:data,alt:"Poster nháp cần kiểm tra",style:"width:100%;height:auto;max-width:420px"}),el("a",{href:data,download:"director-poster-draft.png",text:"Lưu PNG nháp"}));}catch(e){preview.textContent=e?.message||"Không tạo được poster.";}}),preview);
    }
    card.append(row);
   }
   if(t.result?.facts?.sourceProof?.url==="https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang")card.append(el("a",{href:t.result.facts.sourceProof.url,target:"_blank",rel:"noopener noreferrer",text:"Nguồn QR trong kho tri thức đã duyệt"}));
   if(t.result?.facts?.analyticsProvenance==="owner_import_not_live")card.append(el("p",{class:"hint",text:"Metricool: Owner nhập, chưa xác minh trực tiếp · "+t.result.facts.analytics.from+" – "+t.result.facts.analytics.to}));
   if(t.result?.coverage)card.append(el("p",{class:"hint",text:t.result.coverage}));
   if(t.state==="pending_review"&&enabled)card.append(button("Xác nhận nội bộ",()=>run("accept",t.id)));
   if(["queued","pending_review"].includes(t.state))card.append(button("Hủy nhiệm vụ",()=>run("cancel",t.id)));
   return card;
  }));
  notice.textContent=enabled?(r.tasks.length?"Đã tải nhiệm vụ nội bộ.":"Chưa có nhiệm vụ."):"V4 chưa bật hoặc đang khóa an toàn.";
 }
 async function run(action,id){
  if(busy||!request)return;
  busy=true;draw();notice.textContent="Đang đối soát…";
  try{
   if(action==="prepare"){
    const hadPending=!!pending;
    const first=check(await request("list"));render(first);
    if(hadPending&&!pending){parsed=null;input.value="";out.replaceChildren();return;}
    if(!enabled)throw Error("V4 chưa bật hoặc đang khóa an toàn.");
    // If a previous request was committed, the list reconciles it. Never create a second task automatically.
    if(!pending&&action==="prepare"&&parsed===null)return;
    if(!pending){if(parsed?.status!=="plan")return;pending={id:crypto.randomUUID(),brief:parsed.brief,confirm:true};}
    const current=pending;
    const r=check(await request("prepare",current));
    if(r.task?.id!==current.id||!["pending_review","accepted"].includes(r.task.state))throw Error("Chưa xác nhận kết quả.");
    parsed=null;input.value="";out.replaceChildren();
    render(check(await request("list")));
   }else{
    if(action!=="list")check(await request(action,{id,confirm:true}));
    const hadPending=!!pending;render(check(await request("list")));
    if(hadPending&&!pending){parsed=null;input.value="";out.replaceChildren();}
   }
  }catch(e){notice.textContent=(e?.message||"Chưa kết nối được.")+(pending?" Tải nhiệm vụ hoặc thử lại cùng mã.":"");
   if(e?.status===409){pending=null;parsed=null;out.replaceChildren();notice.textContent+=" Hãy tải nhiệm vụ và phân tích lại nếu cần.";}
  }
  finally{busy=false;draw();}
 }
 // No automatic network call on mount, no browser storage of raw requests.
 draw();
 return el("section",{class:"workspace-card","aria-label":"AI Director V4"},el("h2",{text:"AI DIRECTOR V4.0"}),el("p",{class:"hint",text:"Giao nhiệm vụ bằng tiếng Việt. Chỉ nhập nội dung công khai. Không tự duyệt, đăng bài, gửi tin hoặc thay đổi Production."}),input,el("div",{class:"row"},analyze,submit),out,metaBox,evidenceBox,el("div",{class:"row"},refresh),notice,history);
}
