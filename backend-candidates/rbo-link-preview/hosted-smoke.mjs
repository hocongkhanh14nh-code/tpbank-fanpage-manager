// Hosted Preview smoke only. No staff credentials, customer records or mutating actions.
import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const cfg=readFileSync(new URL('../../config.js',import.meta.url),'utf8');
const key=cfg.match(/publishableKey:\s*["'](sb_publishable_[A-Za-z0-9_-]+)["']/)?.[1];
assert.ok(key,'Missing public target client configuration');
const target='https://dxoxpgudpuespexthacv.supabase.co/functions/v1/fanpage-rbo-link-preview-v1';
const origin='https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app';
async function call(action,where=origin){
 const headers={Origin:where,apikey:key,'Content-Type':'application/json'};
 const r=await fetch(target,{method:'POST',headers,body:JSON.stringify({action}),redirect:'error',signal:AbortSignal.timeout(15000)});
 const d=await r.json();return {status:r.status,body:d,cors:r.headers.get('access-control-allow-origin')};
}
const retired={ok:false,reason:'branch_rbo_retired',previewOnly:true,liveAssign:false,send:false};
for(const action of ['staff_config','owner_roster','staff_queue']){
 const result=await call(action);
 assert.equal(result.status,410,action+' must stay retired');
 assert.equal(result.cors,origin);
 assert.deepEqual(result.body,retired);
}
const wrong=await call('staff_config','https://tpbank-ai-fanpage-manager.netlify.app');
assert.equal(wrong.status,403,'Production origin must be rejected');
assert.equal(wrong.cors,'null');
assert.deepEqual(wrong.body,retired);
console.log('Hosted Preview smoke PASS: retired RBO configuration, roster and queue; Production origin denied.');
