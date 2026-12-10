import {CONFIG} from "../config.js";
export const ORIGIN="https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app";
const SOURCE="https://viexnmacvbxfczdkswlj.supabase.co";
export const rboAllowed=()=>location.origin===ORIGIN;
export async function rboCall(body,token){
 if(!rboAllowed())throw Error("Chỉ hỗ trợ Preview #22.");
 const headers={apikey:CONFIG.publishableKey,"Content-Type":"application/json"};
 if(token)headers.Authorization="Bearer "+token;
 const r=await fetch(CONFIG.supabaseUrl+"/functions/v1/fanpage-rbo-link-preview-v1",{method:"POST",headers,body:JSON.stringify(body),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(20000)});
 const d=await r.json();if(!r.ok||d.ok!==true||d.previewOnly!==true||d.syntheticQueue!==true||d.liveAssign!==false||d.send!==false)throw Error(r.status===401?"Phiên xác thực không hợp lệ.":r.status===403?"Không có quyền RBO/Owner.":r.status===409?"Chưa đủ điều kiện hoặc đã bị thu hồi.": "Chưa có kết quả Preview hợp lệ.");
 return d;
}
export async function sourceConfig(){const d=await rboCall({action:"staff_config"});if(d.sourceUrl!==SOURCE||typeof d.publishableKey!=="string"||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(d.publishableKey))throw Error("Sai cấu hình nguồn.");return {url:d.sourceUrl,key:d.publishableKey};}
export async function loginSource(email,password){
 const c=await sourceConfig();
 // Password sent directly to the existing KHCN-TASK Auth service, never to Fanpage backend.
 const r=await fetch(c.url+"/auth/v1/token?grant_type=password",{method:"POST",headers:{apikey:c.key,"Content-Type":"application/json"},body:JSON.stringify({email:email.trim().toLowerCase(),password}),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(15000)});
 const d=await r.json();if(!r.ok||typeof d.access_token!=="string"||!Number.isFinite(Number(d.expires_in))||Number(d.expires_in)<=0)throw Error("Không xác thực được tài khoản KHCN-TASK.");
 return {token:d.access_token,expiresAt:Date.now()+Math.min(900,Number(d.expires_in))*1000};
}
