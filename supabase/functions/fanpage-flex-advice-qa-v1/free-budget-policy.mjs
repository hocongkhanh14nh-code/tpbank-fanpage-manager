// Free QA accounting only: a valid generation does NOT prove a zero charge.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function usageCode(u){
 if(!Number.isSafeInteger(u?.prompt_tokens)||u.prompt_tokens<0||u.prompt_tokens>131072||!Number.isSafeInteger(u?.completion_tokens)||u.completion_tokens<0||u.completion_tokens>512)return null;
 return "in="+u.prompt_tokens+";out="+u.completion_tokens;
}
export async function reconciliationSnapshot(rows,keyFingerprint){
 if(!Array.isArray(rows)||rows.length>100||typeof keyFingerprint!=="string"||!/^([a-f0-9]{64})$/.test(keyFingerprint))return null;
 const canonical=[],seen=new Set();
 let total=0,tokenInput=0,tokenOutput=0;
 for(const r of rows){
  const m=/^in=(\d{1,6});out=(\d{1,3})$/.exec(r?.usage_code||"");
  const begin=Date.parse(r?.created_at),end=Date.parse(r?.finished_at);
  if(!uuid.test(r?.request_id||"")||seen.has(r.request_id)||r.provider!=="groq"||r.model!=="openai/gpt-oss-20b"||r.state!=="uncertain"||r.draft_state!=="complete"||Number(r.ceiling_vnd)!==1000||!Number.isFinite(begin)||!Number.isFinite(end)||end<begin||!m||!usageCode({prompt_tokens:Number(m[1]),completion_tokens:Number(m[2])}))return null;
  seen.add(r.request_id);total+=1000;tokenInput+=Number(m[1]);tokenOutput+=Number(m[2]);
  canonical.push({id:r.request_id,begin,end,usage:r.usage_code});
 }
 canonical.sort((a,b)=>a.id.localeCompare(b.id));
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify({keyFingerprint,canonical})))),v=>v.toString(16).padStart(2,"0")).join("");
 return {digest,count:canonical.length,releaseVnd:total,inputTokens:tokenInput,outputTokens:tokenOutput,from:canonical.length?new Date(Math.min(...canonical.map(x=>x.begin))).toISOString():null,to:canonical.length?new Date(Math.max(...canonical.map(x=>x.end))).toISOString():null,ids:canonical.map(x=>x.id)};
}
export function mayReconcile(snapshot,request){
 return !!snapshot&&snapshot.count>0&&request?.confirm===true&&request?.zeroBillingConfirmed===true&&request?.sameDedicatedAccount===true&&request?.digest===snapshot.digest;
}
export function accountingDecision({dispatched,validResponse,billingConfirmedZero}={}){
 if(dispatched===false)return "release_undispatched";
 if(dispatched===true&&validResponse===true&&billingConfirmedZero===true)return "settle_zero";
 return "hold_for_reconciliation";
}
