import {CONFIG} from '../config.js';
import {allowedOrigin,isProduction,endpoint} from './environment.mjs';
const KEY=isProduction()?'care.production.session.v1':'care.preview.session.v1';
export function clearSession(){try{sessionStorage.removeItem(KEY);}catch{}}
export function getSession(){if(!allowedOrigin(location.origin))return null;try{const s=JSON.parse(sessionStorage.getItem(KEY));const now=Date.now();if(!s?.access_token||!Number.isFinite(s.expires_at)||s.expires_at<=now+1000||!Number.isFinite(s.last)||now-s.last>CONFIG.idleMinutes*60000){clearSession();return null;}return s;}catch{return null;}}
export function requireSession(){const s=getSession();if(!s)throw Error('Phiên chưa đăng nhập hoặc hết hạn. Đăng nhập tại AI Customer Center.');s.last=Date.now();sessionStorage.setItem(KEY,JSON.stringify(s));return s;}
export async function login(email,password,mode='admin'){
 if(!['admin','rbo'].includes(mode))throw Error('Chế độ đăng nhập không hợp lệ.');
 if(!allowedOrigin(location.origin))throw Error('Môi trường không được hỗ trợ.');
 let r;try{r=await fetch(CONFIG.supabaseUrl+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:CONFIG.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({email,password}),cache:'no-store',signal:AbortSignal.timeout(15000)});}catch{throw Error('Không kết nối được Supabase Auth.');}
 let d;try{d=await r.json();}catch{throw Error('Phản hồi đăng nhập không hợp lệ.');}
 if(!r.ok||!d?.access_token)throw Error(r.status===429?'Quá nhiều yêu cầu đăng nhập.':'Đăng nhập không thành công (HTTP '+r.status+').');
 const s={access_token:d.access_token,expires_at:Date.now()+Math.min(3600,Number(d.expires_in)||3600)*1000,last:Date.now()};
 // Membership and server-side authorization are verified before saving token.
 const check=await fetch(CONFIG.supabaseUrl+'/functions/v1/'+endpoint(mode==='rbo'?'operations':'status'),{method:'POST',headers:{apikey:CONFIG.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:mode==='rbo'?'rbo_my_queue':'status'}),cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(!check.ok)throw Error('Không xác minh được quyền tài khoản (HTTP '+check.status+').');
 const status=await check.json();if(mode==='rbo'?(status.preview_only!==true||status.sent!==false||typeof status.staff_code!=='string'):status.mode!=='isolated_read_only')throw Error('Phản hồi xác thực không hợp lệ.');
 sessionStorage.setItem(KEY,JSON.stringify(s));return s;
}
