import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const code=readFileSync(new URL('../supabase/functions/fanpage-owner-v36/policy.js',import.meta.url),'utf8');
const {ownerApprovalPolicy:p,effectiveCompliance:c}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
for(const l of ['PASS','WARNING','FAIL','NONE']){
 assert.equal(p(l,true).allowed,l==='PASS'||l==='WARNING');
 assert.equal(p(l,false).allowed,l==='PASS');
 assert.equal(p(l,'true').allowed,l==='PASS');
 assert.equal(p(l,true).override,l==='WARNING');
}
assert.equal(c({compliance:{overall:'FAIL'}}),'FAIL');
assert.equal(c(JSON.stringify({compliance:{overall:'WARNING'}})),'WARNING');
assert.equal(c({compliance:{overall:'PASS'},requires_compliance_check:'true'}),'NONE');
assert.equal(c({compliance:{overall:'PASS',stale_since:'2026-12-01'}}),'NONE');
assert.equal(c('invalid'),'NONE');
assert.equal(c(JSON.stringify(JSON.stringify({compliance:{overall:'PASS'}}))),'PASS');
console.log('PASS: 16 approval policy + 6 normalization assertions');
