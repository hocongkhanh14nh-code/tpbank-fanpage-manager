// Server-only source identity adapter. No account creation, role grants, or assignment.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
export function createSourceHttp({sourceUrl,publishableKey,fetchImpl=fetch,timeoutMs=5000}){
 const base=new URL(sourceUrl);
 if(base.protocol!=='https:'||!/^([a-z0-9]+)\.supabase\.co$/.test(base.hostname)||base.username||base.password||base.port||base.pathname!=='/'||base.search||base.hash)throw Error('source_config');
 if(typeof publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>10000)throw Error('source_config');
 async function get(path,token){
  if(typeof token!=='string'||token.length>8192||!JWT.test(token))return null;
  const response=await fetchImpl(new URL(path,base),{method:'GET',headers:{apikey:publishableKey,Authorization:`Bearer ${token}`,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeoutMs)});
  if(response.status===401||response.status===403)return null;
  if(!response.ok)throw Error('source_unavailable');
  return await response.json();
 }
 async function profile(token,id){
  if(!UUID.test(id||''))return null;
  const rows=await get(`/rest/v1/profiles?select=id,team_id,role,is_active&id=eq.${id}&limit=2`,token);
  if(!Array.isArray(rows)||rows.length!==1)return null;
  const p=rows[0];
  if(p.id!==id||!UUID.test(p.team_id||'')||p.role!=='member'||p.is_active!==true)return null;
  return {id:p.id,teamId:p.team_id,role:p.role,active:true};
 }
 return {
  async getSourceUser(token){
   const u=await get('/auth/v1/user',token);
   if(!u||!UUID.test(u.id||'')||!u.email_confirmed_at||u.is_anonymous===true||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))return null;
   if(!await profile(token,u.id))return null;
   return {id:u.id,emailConfirmed:true,active:true,issuerVerified:true};
  },
  getSourceProfile:profile
 };
}
