import postgres from "npm:postgres@3.4.7";
import {createSharedLedger} from "../../scripts/cloud-first-shared-ledger.mjs";
import {estimateProviderCeiling} from "../../hybrid-ai-policy.mjs";
const connection=Deno.env.get("QA_LOCAL_DB")||"";
const u=new URL(connection);
if(u.hostname!=="127.0.0.1"||u.port!=="54322"||u.pathname!=="/postgres")throw Error("nonlocal_database_blocked");
const db=postgres(connection,{ssl:false,max:8,prepare:false});
const assert=(b,m)=>{if(!b)throw Error(m)};
const owner="12345678-1234-4234-8234-123456789012",other="22345678-1234-4234-8234-123456789012";
const apiKey="synthetic-key-only";
const task={mode:"synthetic",agent:"marketing",dataClass:"public_catalog",complexity:"routine",topic:"qr"};
const provider="groq",model="openai/gpt-oss-20b";
const price={provider,model,inputVndPerMillion:5000,outputVndPerMillion:10000,bufferBps:12000,verifiedUntil:new Date(Date.now()+86400000).toISOString(),approved:true,retentionVerified:true,hardCapVerified:true,dedicatedKeyVerified:true};
const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(apiKey))),x=>x.toString(16).padStart(2,"0")).join("");
const ceiling=estimateProviderCeiling(task,provider,price);
const id=()=>crypto.randomUUID();
const make=(requestId,ownerId=owner,key=apiKey,approvedPrice=price)=>createSharedLedger({db,ownerId,task,provider,requestId,apiKey:key,approvedPrice});
const reserve=(l,requestId,p=price)=>l.reserve({requestId,provider,model,ceiling,price:p});
try{
 await db`insert into fanpage.members values(${owner}::uuid,'owner',true),(${other}::uuid,'editor',true)`;
 await db`insert into fanpage_care_v1.controls values(true,true,true,150000)`;
 await db`insert into fanpage_care_v1.monthly_budget(month_start,cap_vnd,reserved_vnd) values(date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date,${ceiling*2+7000},7000)`;
 await db`insert into fanpage_care_v1.providers(provider,model,enabled,data_authorized,approved_by,approved_at,price_valid_until,price_bound) values(${provider},${model},true,true,${owner}::uuid,now(),${price.verifiedUntil}::timestamptz,${db.json({cloudFirstPriceV1:price,keyFingerprint:fingerprint})})`;
 for(const [actor,key] of [[other,apiKey],[owner,"wrong-synthetic-key"]]){
  const rid=id(),l=await make(rid,actor,key);assert(!(await reserve(l,rid)).ok,"unauthorized reserve");
 }
 const ids=Array.from({length:8},id),ledgers=await Promise.all(ids.map(x=>make(x)));
 const results=await Promise.all(ledgers.map((l,i)=>reserve(l,ids[i])));
 const winners=results.map((x,i)=>x.ok?i:-1).filter(x=>x>=0);
 assert(winners.length===2,"concurrency cap");
 const [a,b]=winners;
 const [before]=await db`select reserved_vnd,spent_vnd from fanpage_care_v1.monthly_budget`;
 assert(Number(before.reserved_vnd)===7000+2*ceiling,"shared cap");
 assert(!(await reserve(await make(ids[a]),ids[a])).ok,"duplicate");
 assert((await ledgers[a].uncertain(ids[a])).ok,"uncertain");
 assert(!(await ledgers[a].settle({requestId:ids[a],actualVnd:0})).ok,"uncertain cannot release");
 assert((await ledgers[b].settle({requestId:ids[b],actualVnd:1})).ok,"settle");
 assert(!(await ledgers[b].settle({requestId:ids[b],actualVnd:1})).ok,"double settlement");
 const [after]=await db`select reserved_vnd,spent_vnd from fanpage_care_v1.monthly_budget`;
 assert(Number(after.reserved_vnd)===7000+ceiling&&Number(after.spent_vnd)===1,"atomic balance");
 const [counts]=await db`select count(*) filter(where state='uncertain')::int as uncertain,count(*) filter(where state='settled')::int as settled from fanpage_care_v1.reservations`;
 assert(counts.uncertain===1&&counts.settled===1,"states");
 console.log("Cloud-first shared PostgreSQL ledger: concurrent cap, existing reservation, duplicate, wrong actor/key, uncertain charge and settlement PASS");
}finally{await db.end({timeout:5})}
