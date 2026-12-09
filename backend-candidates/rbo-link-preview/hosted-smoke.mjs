// Hosted Preview smoke only. No staff credentials, customer records or mutating actions.
import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const cfg=readFileSync(new URL('../../config.js',import.meta.url),'utf8');
const key=cfg.match(/publishableKey:\s*["'](sb_publishable_[A-Za-z0-9_-]+)["']/)?.[1];
assert.ok(key,'Missing public target client configuration');
const target='https://dxoxpgudpuespexthacv.supabase.co/functions/v1/fanpage-rbo-link-preview-v1';
const origin='https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app';
async function call(action,where=origin,token){
 const headers={Origin:where,apikey:key,'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;
 const r=await fetch(target,{method:'POST',headers,body:JSON.stringify({action}),redirect:'error',signal:AbortSignal.timeout(15000)});
 const d=await r.json();return {status:r.status,body:d,cors:r.headers.get('access-control-allow-origin')};
}
const c=await call('staff_config');assert.equal(c.status,200,'Hosted source configuration unavailable');assert.equal(c.cors,origin);assert.equal(c.body.ok,true);assert.equal(c.body.previewOnly,true);assert.equal(c.body.syntheticQueue,true);assert.equal(c.body.liveAssign,false);assert.equal(c.body.send,false);assert.equal(c.body.sourceUrl,'https://viexnmacvbxfczdkswlj.supabase.co');assert.ok(/^sb_publishable_[A-Za-z0-9_-]+$/.test(c.body.publishableKey||''),'Invalid public source configuration');
const wrong=await call('staff_config','https://tpbank-ai-fanpage-manager.netlify.app');assert.equal(wrong.status,403,'Production origin must be rejected');assert.equal(wrong.body.ok,false);assert.equal(Object.hasOwn(wrong.body,'publishableKey'),false);
const noAuth=await call('owner_roster');assert.equal(noAuth.status,401,'Owner roster must require authorization');assert.equal(Object.hasOwn(noAuth.body,'rows'),false);
const noStaff=await call('staff_queue');assert.equal(noStaff.status,401,'Staff queue must require authorization');assert.equal(Object.hasOwn(noStaff.body,'rows'),false);
console.log('Hosted Preview smoke PASS: configuration, exact-origin denial, unauthenticated owner/staff denial. No mutations or credentials.');
