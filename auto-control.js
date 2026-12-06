export function automationPanel({el,call,readLive=null}){
 const root=el("section",{class:"workspace-card hybrid-import",id:"automation-control"});const live=location.origin==="https://tpbank-ai-fanpage-manager.netlify.app";
 const status=el("p",{id:"auto-status",role:"status",class:"hint",text:"Đang đọc cài đặt…"}),switches=el("div",{id:"auto-switches"}),testBox=el("div",{id:"auto-test-box"}),history=el("div",{id:"auto-history"}),diagnostics=el("div",{id:"auto-diagnostics"});
 let data=null,liveStatus=null,busy=false;
 const labels={master_enabled:"AI tự động — công tắc tổng",messenger_enabled:"Tin nhắn Messenger",comment_enabled:"Bình luận Facebook"};
 const states={sent:"Meta xác nhận đã gửi",failed:"Meta từ chối / lỗi",uncertain:"Chưa xác định — không tự gửi lại",disabled:"AI đang tắt",handoff:"Chuyển người phụ trách",test_required:"Ngoài phạm vi thử nghiệm",reserved:"Đang xử lý",cancelled:"Đã dừng trước gửi",rate_limited:"Giới hạn thử nghiệm"};
 const channel=x=>x==="messenger"?"Messenger":"Bình luận";
 const time=x=>new Date(x).toLocaleString("vi-VN");
 const alive=()=>root.isConnected;
 function render(){
 if(!data?.settings){switches.replaceChildren();return;}
 const s=data.settings;
 const f=liveStatus?.faq_live;status.textContent="Công tắc tổng: "+(s.master_enabled?"BẬT":"TẮT")+(live?(f?" · Messenger "+(f.messenger_effective?"BẬT":"TẮT")+" · Bình luận "+(f.comment_effective?"BẬT":"TẮT"):" · Chưa xác minh trạng thái phản hồi thật"):" · Chế độ thử có kiểm soát");
 switches.replaceChildren(...Object.entries(labels).map(([key,label])=>{
 const on=s[key]===true;
 const btn=el("button",{id:"auto-"+key,class:on?"btn premium-switch btn-state-on":"btn premium-switch btn-state-off",type:"button",disabled:busy,"aria-pressed":String(on),text:on?"BẬT":"TẮT",onclick:async()=>{
 if(busy)return;if(!on&&!confirm("Bật "+label+"? Công tắc này chỉ cho phép xử lý khi các chốt phản hồi khác cũng hợp lệ."))return;
 busy=true;render();testBox.replaceChildren();
 try{const r=await call("set",{field:key,value:!on,expected_revision:s.revision,confirm:true});data={...data,settings:r.settings};if(readLive)liveStatus=await readLive().catch(()=>null);}
 catch(e){status.textContent=e.message;try{data=await call("status")}catch{data=null;}const error=el("p",{class:"alert alert-error",text:e.message});testBox.replaceChildren(error);}
 finally{busy=false;if(alive())render();}
 }});
 return el("div",{class:"workspace-row"},el("div",{class:"workspace-grow"},el("strong",{text:label}),el("small",{text:key==="master_enabled"?"Tắt tổng dừng cả hai kênh":(!s.master_enabled?"Tạm dừng do công tắc tổng đang tắt":(on?(live?"Đã bật công tắc kênh":"Đang cho phép thử có mã"):"Đang tắt"))})),btn);
 }));
 }
 async function load(){if(busy)return;busy=true;render();try{[data,liveStatus]=await Promise.all([call("status"),readLive?readLive().catch(()=>null):Promise.resolve(null)]);if(alive()){busy=false;render();}}catch(e){data=null;status.textContent=e.message;}finally{busy=false;if(alive())render();}}
 async function createTest(ch){
 if(busy||!data?.settings)return;
 if(!confirm("Tạo mã thử một lần cho "+channel(ch)+"? Chỉ gửi mã bằng tài khoản Facebook dùng để kiểm thử. Không nhập dữ liệu khách hàng."))return;
 busy=true;render();testBox.textContent="Đang tạo mã…";
 try{const r=await call("create_test",{channel:ch,confirm:true});if(!alive())return;
 const code=el("input",{id:"auto-test-code",readonly:true,type:"text",value:r.code});
 testBox.replaceChildren(el("p",{class:"hint",text:"Dùng tài khoản Meta có vai trò thử nghiệm, "+(ch==="messenger"?"gửi tin nhắn":"bình luận vào bài của Trang")+" đúng nguyên mã sau. Mã dùng một lần, hết hạn "+time(r.expires_at)+". Không chia sẻ mã cho khách hàng."}),code,el("button",{class:"btn btn-ghost",type:"button",text:"Sao chép mã thử",onclick:async()=>{try{await navigator.clipboard.writeText(code.value);}catch{code.select();}}}),el("p",{class:"hint",text:"Phản hồi đã được Meta xác nhận sẽ mở phiên thử FAQ 30 phút cho người dùng này. Tắt công tắc sẽ kết thúc phiên."}));
 }catch(e){if(alive())testBox.textContent=e.message;}finally{busy=false;if(alive())render();}
 }
 async function log(){
 try{const r=await call("history");if(!alive())return;
 const changes=(r.settings||[]).map(x=>el("p",{class:"hint",text:time(x.created_at)+" · "+Object.keys(labels).filter(k=>x.previous[k]!==x.next[k]).map(k=>labels[k]+": "+(x.next[k]?"BẬT":"TẮT")).join(" · ")}));
 const replies=(r.replies||[]).map(x=>el("p",{class:"hint",text:time(x.created_at)+" · "+channel(x.channel)+" · "+(states[x.state]||x.state)+" · "+x.reason+(x.meta_code?" · Meta "+x.meta_code:"")}));
 history.replaceChildren(el("h4",{text:"Lịch sử bật/tắt"}),...(changes.length?changes:[el("p",{class:"hint",text:"Chưa thay đổi cài đặt."})]),el("h4",{text:"Nhật ký phản hồi (7 ngày)"}),...(replies.length?replies:[el("p",{class:"hint",text:"Chưa có sự kiện V4.0."})]));
 }catch(e){if(alive())history.textContent=e.message;}
 }
 async function inspect(){
 diagnostics.textContent="Đang đọc đăng ký Meta và bộ đếm Webhook…";
 try{const [m,d]=await Promise.all([call("meta_diagnostics"),call("diagnostics")]);if(!alive())return;
 diagnostics.replaceChildren(el("p",{class:"hint",text:m.verified?"Meta xác nhận app "+(m.app_subscribed?"đã đăng ký":"chưa thấy đăng ký")+" · "+(m.fields||[]).join(", "):"Chưa đọc được đăng ký từ Meta"+(m.meta_code?" (mã "+m.meta_code+")":"")}),el("p",{class:"hint",text:m.app?.verified?"Cấp ứng dụng — Page: "+(m.app.page_fields||[]).join(", ")+" · Callback "+(m.app.callback_matches?"khớp":"chưa khớp")+" · "+(m.app.page_active?"đang hoạt động":"chưa xác nhận hoạt động")+(m.app.user_fields?.includes("feed")&&!m.app.page_fields?.includes("feed")?" · feed đang ở User, cần đăng ký đối tượng Page.":""):"Chưa xác minh đăng ký cấp ứng dụng."}),...((d.items||[]).map(x=>el("p",{class:"hint",text:x.kind+": "+x.total}))));
 }catch(e){if(alive())diagnostics.textContent=e.message;}
 }
 root.replaceChildren(el("h3",{text:"Điều khiển phản hồi"}),status,el("p",{class:"hint",text:"Chỉ phản hồi kiến thức công khai đã xác minh; trường hợp nhạy cảm chuyển nhân viên."}),switches,el("div",{class:"row"},el("button",{class:"btn btn-ghost",id:"auto-refresh",type:"button",text:"Đọc lại cài đặt",onclick:load}),el("button",{class:"btn btn-primary",id:"auto-test-messenger",type:"button",text:"Tạo mã thử Messenger",onclick:()=>createTest("messenger")}),el("button",{class:"btn btn-primary",id:"auto-test-comment",type:"button",text:"Tạo mã thử bình luận",onclick:()=>createTest("comment")})),testBox,el("div",{class:"row"},el("button",{class:"btn btn-ghost",id:"auto-read-history",type:"button",text:"Xem nhật ký AI",onclick:log}),el("button",{class:"btn btn-ghost",id:"auto-diagnose",type:"button",text:"Kiểm tra đăng ký Webhook",onclick:inspect}),el("a",{href:"https://business.facebook.com/latest/inbox/",target:"_blank",rel:"noopener noreferrer",text:"Trả lời thủ công tại Meta"})),history,diagnostics);
 if(live){const fold=el("details",{class:"v51-fold care-technical"},el("summary",{text:"Công cụ & nhật ký"}));const buttons=el("div",{class:"care-actions"});for(const id of ["auto-refresh","auto-test-messenger","auto-test-comment","auto-read-history","auto-diagnose"]){const b=root.querySelector("#"+id);if(b)buttons.append(b);}for(const link of root.querySelectorAll("a")){link.classList.add("btn","btn-ghost");buttons.append(link);}root.querySelectorAll(":scope > .row").forEach(row=>{if(!row.childNodes.length)row.remove();});fold.append(buttons,testBox,history,diagnostics);root.append(fold);}
 queueMicrotask(load);return root;
}