// Local contract prototype only. No network, OAuth, live connector or PWA deployment.
import { createHash } from 'node:crypto';
export const BRAND = '8579822';
export const PAGE = '103251161490806';
export const BASELINE = '01a0c04781b5632ce22ef36777a7f4786dd411f7';
export const fingerprint = (p) => createHash('sha256').update(JSON.stringify([p.id,p.approvalId,p.version,p.caption,p.posterHashes,p.scheduledAt,BRAND,PAGE])).digest('hex');
const result=(state,reason,extra={})=>({state,reason,...extra});
export function checkCandidate(p,ctx){
 if(!ctx || ctx.mode!=='mock')return result('BLOCKED','LIVE_PROVIDER_NOT_APPROVED');
 if(ctx.actorRole!=='owner'||ctx.actorActive!==true)return result('BLOCKED','OWNER_REQUIRED');
 if(p?.status!=='approved'||!p.id||!p.approvalId||!p.version||!p.caption?.trim())return result('BLOCKED','APPROVAL_REQUIRED');
 if(p.brandId!==BRAND||p.pageId!==PAGE)return result('BLOCKED','WRONG_DESTINATION');
 if(!Array.isArray(p.posterHashes)||p.posterHashes.length<1||p.posterHashes.length>4||p.posterHashes.some(x=>typeof x!=='string'||!(/^[a-f0-9]{64}$/).test(x))||ctx.posterBytesVerified!==true)return result('BLOCKED','POSTER_NOT_VERIFIED');
 if(!Number.isFinite(ctx.now)||!Number.isFinite(Date.parse(p.scheduledAt))||Date.parse(p.scheduledAt)<=ctx.now)return result('BLOCKED','INVALID_SCHEDULE');
 if(ctx.metaState!=='cancelled'||ctx.activeMetaJobs!==0||ctx.metaAttempts!==0||ctx.metaRemoteId!=null)return result('BLOCKED','META_NOT_PROVEN_STOPPED');
 if(ctx.calendarComplete!==true||ctx.existingExternalMatches!==0)return result('BLOCKED','EXTERNAL_CALENDAR_CONFLICT');
 if(!Number.isSafeInteger(ctx.remainingQuota)||ctx.remainingQuota<1||ctx.quotaVerified!==true)return result('BLOCKED','QUOTA_UNKNOWN_OR_EXHAUSTED');
 if(ctx.snapshotHash!==fingerprint(p))return result('BLOCKED','STALE_APPROVAL');
 return result('READY_MOCK','VALIDATED',{key:fingerprint(p)});
}
// This harness models a durable, atomic outbox; in-memory Map is strictly for tests.
// A real implementation requires a transactional DB claim + provider-specific reconciliation.
export async function scheduleMock(p,ctx,store,provider){
 if(ctx?.mode!=='mock'||provider?.kind!=='mock')return result('BLOCKED','LIVE_PROVIDER_NOT_APPROVED');
 const key=fingerprint(p);const existing=store.get(key);
 if(existing)return existing; // never replay ambiguous or accepted writes
 const gate=checkCandidate(p,ctx);if(gate.state!=='READY_MOCK')return gate;
 store.set(key,result('SUBMITTING','CLAIMED',{key})); // claim before await, only atomic in a single local JS process
 try{
  const r=await provider.schedule({brandId:BRAND,pageId:PAGE,caption:p.caption,posterHashes:[...p.posterHashes],scheduledAt:p.scheduledAt,key});
  const next=r?.uuid&&r?.state==='PENDING'&&r.brandId===BRAND&&r.pageId===PAGE&&r.scheduledAt===p.scheduledAt?result('SCHEDULED','PROVIDER_ACCEPTED',{key,uuid:r.uuid}):result('UNCERTAIN','UNVERIFIED_RESPONSE',{key});
  store.set(key,next);return next;
 }catch{const next=result('UNCERTAIN','NO_SAFE_RETRY',{key});store.set(key,next);return next;}
}
export function reconcileMock(record,receipt,independentProof=false){
 if(!record?.uuid||receipt?.uuid!==record.uuid||receipt?.brandId!==BRAND||receipt?.pageId!==PAGE)return result('UNCERTAIN','RECEIPT_MISMATCH');
 if(receipt.state!=='PUBLISHED'||!/^\d+$/.test(receipt.postId||''))return result(receipt.state==='PENDING'?'SCHEDULED':'UNCERTAIN','NOT_CONFIRMED_PUBLISHED');
 try{const url=new URL(receipt.publicUrl);if(url.protocol!=='https:'||!['facebook.com','www.facebook.com','m.facebook.com'].includes(url.hostname)||url.username||url.password||!url.pathname.endsWith('/'+receipt.postId))throw Error();}catch{return result('UNCERTAIN','INVALID_PERMALINK');}
 return result(independentProof===true?'PUBLIC_VERIFIED':'PUBLISHED_UNVERIFIED',independentProof===true?'EXTERNAL_ACCOUNT_CONFIRMED':'VISIBILITY_NOT_CONFIRMED',{postId:receipt.postId,publicUrl:receipt.publicUrl});
}
