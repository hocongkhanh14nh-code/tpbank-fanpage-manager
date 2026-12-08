// Shared production-structure ledger adapter, source only. No hosted connection or endpoint here.
// Caller supplies a trusted server DB client and authenticated Owner ID; CI uses disposable PostgreSQL.
import {estimateProviderCeiling,buildProviderCandidate} from "../hybrid-ai-policy.mjs";
const S="fanpage_care_v1"; // fixed schema, never user-selectable
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=150000;
const no=()=>({ok:false});
const same=(a,b)=>a&&b&&typeof a==="object"&&typeof b==="object"&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k]);
export async function createSharedLedger({db,ownerId,task,provider,requestId,apiKey,approvedPrice}={}){
 if(!db||typeof db.begin!=="function"||!uuid.test(ownerId||"")||!uuid.test(requestId||"")||typeof apiKey!=="string"||!apiKey||!buildProviderCandidate(task,provider))throw Error("trusted_server_scope_required");
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(apiKey))),x=>x.toString(16).padStart(2,"0")).join("");
 let reserved=false;
 const candidate=buildProviderCandidate(task,provider),model=candidate.body.model;
 return {
  async reserve(r){
   if(reserved||r?.requestId!==requestId||r.provider!==provider||r.model!==model||!same(r.price,approvedPrice)||!amount(r.ceiling)||r.ceiling===0)return no();
   const result=await db.begin(async tx=>{
    const [owner]=await tx`select role,is_active from fanpage.members where user_id=${ownerId}::uuid for share`;
    if(owner?.role!=="owner"||owner.is_active!==true)return no();
    const [control]=await tx`select cap_vnd,external_data_authorized,allow_fallback from fanpage_care_v1.controls where id=true for share`;
    if(control?.external_data_authorized!==true||provider==="openai"&&control.allow_fallback!==true)return no();
    const [p]=await tx`select price_bound,price_valid_until,extract(epoch from now())*1000 as now_ms from fanpage_care_v1.providers where provider=${provider} and model=${model} and enabled and data_authorized and approved_by is not null and approved_at is not null and price_valid_until>now() for share`;
    // Legacy free-tier attestations intentionally fail. New explicit paid price and exact key binding required.
    if(!p||!same(p.price_bound?.cloudFirstPriceV1,approvedPrice)||p.price_bound?.keyFingerprint!==fingerprint||Date.parse(approvedPrice.verifiedUntil)>new Date(p.price_valid_until).getTime()||estimateProviderCeiling(task,provider,approvedPrice,Number(p.now_ms))!==r.ceiling)return no();
    const [b]=await tx`select month_start::text as month,cap_vnd,spent_vnd,reserved_vnd from fanpage_care_v1.monthly_budget where month_start=date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date for update`;
    if(!b||![b.cap_vnd,b.spent_vnd,b.reserved_vnd,control.cap_vnd].map(Number).every(amount)||Number(b.spent_vnd)+Number(b.reserved_vnd)+r.ceiling>Math.min(150000,Number(b.cap_vnd),Number(control.cap_vnd)))return no();
    const [created]=await tx`insert into fanpage_care_v1.reservations(request_id,month_start,provider,model,ceiling_vnd,state) values(${requestId}::uuid,${b.month}::date,${provider},${model},${r.ceiling},'reserved') on conflict(request_id) do nothing returning request_id`;
    if(!created)return no();
    const [updated]=await tx`update fanpage_care_v1.monthly_budget set reserved_vnd=reserved_vnd+${r.ceiling} where month_start=${b.month}::date returning month_start`;
    if(!updated)throw Error("budget_atomic_failure");
    return {ok:true};
   });
   reserved=result.ok===true;return result;
  },
  async uncertain(id){
   if(!reserved||id!==requestId)return no();
   const [row]=await db`update fanpage_care_v1.reservations set state='uncertain' where request_id=${requestId}::uuid and provider=${provider} and model=${model} and state='reserved' returning request_id`;
   if(row)reserved=false;
   return {ok:!!row};
  },
  async settle(r){
   if(!reserved||r?.requestId!==requestId||!amount(r.actualVnd))return no();
   const result=await db.begin(async tx=>{
    const [lookup]=await tx`select month_start::text as month from fanpage_care_v1.reservations where request_id=${requestId}::uuid and provider=${provider} and model=${model}`;
    if(!lookup)return no();
    const [b]=await tx`select reserved_vnd,spent_vnd,cap_vnd from fanpage_care_v1.monthly_budget where month_start=${lookup.month}::date for update`;
    const [row]=await tx`select ceiling_vnd,state from fanpage_care_v1.reservations where request_id=${requestId}::uuid and provider=${provider} and model=${model} for update`;
    if(!b||!row||row.state!=="reserved"||!amount(Number(row.ceiling_vnd))||r.actualVnd>Number(row.ceiling_vnd)||Number(b.reserved_vnd)<Number(row.ceiling_vnd))return no();
    const [settled]=await tx`update fanpage_care_v1.reservations set state='settled',actual_vnd=${r.actualVnd},settled_at=now() where request_id=${requestId}::uuid and state='reserved' returning request_id`;
    if(!settled)throw Error("reservation_atomic_failure");
    const [updated]=await tx`update fanpage_care_v1.monthly_budget set reserved_vnd=reserved_vnd-${Number(row.ceiling_vnd)},spent_vnd=spent_vnd+${r.actualVnd} where month_start=${lookup.month}::date returning month_start`;
    if(!updated)throw Error("budget_atomic_failure");
    return {ok:true};
   });
   if(result.ok)reserved=false;return result;
  }
 };
}
