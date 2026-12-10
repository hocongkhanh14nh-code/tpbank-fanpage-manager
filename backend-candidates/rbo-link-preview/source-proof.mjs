// Server-only candidate; no hosted endpoint or account grant. Never accept identity flags from request body.
import {createHash} from 'node:crypto';
export const ORIGIN='https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const CODE=/^KHCN-RBO(0[1-9]|1[0-2])$/;
const hash=(prefix,v)=>createHash('sha256').update(prefix+v.toLowerCase()).digest('hex');
const stop=(status,reason)=>({status,body:{ok:false,reason,previewOnly:true,linked:false,available:false,assign:false,send:false}});
export function createProofHandler(deps){
 if(!deps||!['getSourceUser','getSourceProfile','readCandidate','previewLocked'].every(k=>typeof deps[k]==='function')||typeof deps.approvedDecision!=='string'||!deps.approvedDecision.trim())throw Error('trusted_adapters_required');
 return async req=>{
  if(req?.origin!==ORIGIN||req.method!=='POST')return stop(403,'scope');
  if(!req.body||Object.keys(req.body).length!==1||req.body.action!=='check_own_pending')return stop(400,'action');
  if(typeof req.authorization!=='string'||req.authorization.length>8192||!req.authorization.startsWith('Bearer '))return stop(401,'auth');
  const token=req.authorization.slice(7);if(!JWT.test(token))return stop(401,'auth');
  try{
   if(await deps.previewLocked()!==true)return stop(409,'locked');
   const u=await deps.getSourceUser(token);
   if(!u||!UUID.test(u.id||'')||u.emailConfirmed!==true||u.active!==true||u.issuerVerified!==true)return stop(401,'auth');
   const p=await deps.getSourceProfile(token,u.id);
   if(!p||p.id!==u.id||!UUID.test(p.teamId||'')||p.role!=='member'||p.active!==true)return stop(403,'not_eligible');
   const sr=hash('khcn-task:staff-v1:',u.id),tr=hash('khcn-task:team-v1:',p.teamId);
   const row=await deps.readCandidate(sr,tr);
   if(!row||row.source_ref!==sr||row.team_ref!==tr||row.decision_ref!==deps.approvedDecision||!CODE.test(row.staff_code||'')||row.state!=='pending_link'||row.available!==false||row.capacity!==5)return stop(403,'not_eligible');
   return {status:200,body:{ok:true,staffCode:row.staff_code,state:'pending_link',previewOnly:true,linked:false,available:false,assign:false,send:false}};
  }catch{return stop(503,'verification_unavailable');}
 };
}
