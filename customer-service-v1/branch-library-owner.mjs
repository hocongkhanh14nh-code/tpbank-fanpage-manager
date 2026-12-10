import {CONFIG} from "../config.js";
import {makeBranchLibraryPanel} from "./branch-library.mjs";
const $=id=>document.getElementById(id);
const origin="https://tpbank-ai-fanpage-manager.netlify.app";
const supabase="https://dxoxpgudpuespexthacv.supabase.co";
let token="", epoch=0;
const login=$("owner-login"), notice=$("owner-notice"), pass=$("owner-password");
const panel=makeBranchLibraryPanel({node:(tag,label)=>Object.assign(document.createElement(tag),{textContent:label}),token:()=>token,epoch:()=>epoch,onExpired:()=>reset("Phiên đã hết hạn. Đăng nhập lại để tiếp tục."),production:true});
$("owner-library").append(panel.box);
function reset(message="Chưa đăng nhập."){
 ++epoch;token="";pass.value="";panel.clear();$("owner-library").hidden=true;$("owner-logout").hidden=true;$("owner-sign-in").hidden=false;notice.textContent=message;
}
async function signIn(){
 if(login.disabled)return;
 if(location.origin!==origin||new URL(CONFIG.supabaseUrl).origin!==supabase){notice.textContent="Trang này chỉ hoạt động trên Fanpage Manager Production.";return;}
 const email=$("owner-email").value.trim(), password=pass.value;
 if(!email||!password){notice.textContent="Nhập email và mật khẩu Owner.";return;}
 login.disabled=true;notice.textContent="Đang xác minh quyền Owner…";pass.value="";
 const current=++epoch, request={cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(15000)};
 const headers={apikey:CONFIG.publishableKey,"Content-Type":"application/json"};
 try{
  const r=await fetch(supabase+"/auth/v1/token?grant_type=password",{...request,method:"POST",headers,body:JSON.stringify({email,password})});
  if(!r.ok)throw Error("auth");
  const {access_token:next}=await r.json();
  if(typeof next!=="string"||!next)throw Error("auth");
  const check=await fetch(supabase+"/functions/v1/fanpage-branch-library-v1",{...request,method:"POST",headers:{...headers,Authorization:"Bearer "+next},body:JSON.stringify({action:"list"})});
  if(!check.ok)throw Error(check.status===403?"role":"network");
  const proof=await check.json();
  if(proof.scope!=="branch_library_production"||proof.sent!==false||proof.providerCalls!==0)throw Error("network");
  if(current!==epoch)return;
  token=next;$("owner-library").hidden=false;$("owner-logout").hidden=false;$("owner-sign-in").hidden=true;notice.textContent="Đã xác minh Owner. Không bật gửi khách hàng.";
  await panel.start();
 }catch(err){if(current===epoch)reset(err.message==="auth"?"Không đăng nhập được. Kiểm tra tài khoản Owner.":err.message==="role"?"Tài khoản chưa có quyền Owner hoặc Kho tri thức đang khóa.":"Chưa kết nối được Kho tri thức Production. Vui lòng thử lại.");}
 finally{login.disabled=false;}
}
login.addEventListener("click",signIn);
pass.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();signIn();}});
$("owner-logout").addEventListener("click",()=>reset("Đã đăng xuất khỏi Kho tri thức."));
addEventListener("pagehide",()=>reset());
