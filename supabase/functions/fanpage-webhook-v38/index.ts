import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {verifySignature,verificationToken,safeEqual,hmacHex,incomingEvents} from "./signature.js";
import {classify} from "./policy.js";
const secret=Deno.env.get("META_APP_SECRET")||"";
const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
let db:any;
function sql(){if(!dbUrl)throw Error("UNAVAILABLE");return db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:20});}
function response(body:string,status=200){return new Response(body,{status,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});}
Deno.serve(async(req:Request)=>{
 try{
 if(!secret||!dbUrl)return response("NOT_CONFIGURED",503);
 if(req.method==="GET"){
 const u=new URL(req.url),challenge=u.searchParams.get("hub.challenge")||"";
 if(u.searchParams.get("hub.mode")!=="subscribe"||!challenge||challenge.length>128||!safeEqual(u.searchParams.get("hub.verify_token"),await verificationToken(secret)))return response("FORBIDDEN",403);
 await sql()`INSERT INTO fanpage_preview_v37.webhook_checks(id,verified_at) VALUES(true,now()) ON CONFLICT(id) DO UPDATE SET verified_at=now()`;
 return response(challenge);
 }
 if(req.method!=="POST")return response("METHOD_NOT_ALLOWED",405);
 const declared=Number(req.headers.get("content-length")||0);
 if(declared>262144)return response("TOO_LARGE",413);
 const reader=req.body?.getReader();if(!reader)return response("INVALID",400);
 const chunks:Uint8Array[]=[];let total=0;
 for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>262144){await reader.cancel();return response("TOO_LARGE",413);}chunks.push(value);}
 const raw=new Uint8Array(total);let offset=0;for(const c of chunks){raw.set(c,offset);offset+=c.length;}
 if(!await verifySignature(secret,raw,req.headers.get("x-hub-signature-256")))return response("FORBIDDEN",403);
 let payload:any;try{payload=JSON.parse(new TextDecoder().decode(raw));}catch{return response("INVALID",400);}
 await sql().begin(async(tx:any)=>{
 const checked=await tx`SELECT verified_at FROM fanpage_preview_v37.webhook_checks WHERE id=true`;
 if(!checked.length)return;
 const rows=await tx`SELECT external_page_id,granted_scopes FROM fanpage.publishing_accounts WHERE platform='facebook' AND connection_status='connected' AND token_vault_id IS NOT NULL`;
 if(rows.length!==1)return;
 const page=String(rows[0].external_page_id),scopes=rows[0].granted_scopes||[];
 if(!scopes.includes("pages_manage_metadata"))return;
 const events=incomingEvents(payload,page).filter(e=>e.channel==="messenger"?scopes.includes("pages_messaging"):scopes.includes("pages_read_engagement")&&scopes.includes("pages_read_user_content"));
 if(!events.length)return;
 const entries=await tx`SELECT id,question,answer,source_url,active FROM fanpage_preview_v37.knowledge WHERE active AND valid_from<=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND valid_until>=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date ORDER BY created_at DESC LIMIT 200`;
 for(const e of events){
 const digest=await hmacHex(secret,"receipt-v38:"+page+":"+e.key);
 const result=classify(e.text,e.channel,entries);
 await tx`INSERT INTO fanpage_preview_v37.webhook_receipts(event_key,channel,category,outcome) VALUES(${digest},${e.channel},${result.category},${result.outcome}) ON CONFLICT(event_key) DO NOTHING`;
 }
 await tx`DELETE FROM fanpage_preview_v37.webhook_receipts WHERE received_at<now()-interval '7 days'`;
 });
 return response("EVENT_RECEIVED");
 }catch(e){console.error("fanpage-webhook-v38 failure",e instanceof Error?e.name:"unknown");return response("TEMPORARILY_UNAVAILABLE",503);}
});