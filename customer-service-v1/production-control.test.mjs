import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {allowedOrigin,endpoint,PREVIEW_ORIGIN,PRODUCTION_ORIGIN,INTEGRATED_ORIGIN} from './environment.mjs';
for(const name of ['status','operations','knowledge','provider'])test('separate endpoint '+name,()=>{assert.equal(endpoint(name,PRODUCTION_ORIGIN),'fanpage-care-v1-prod-'+name);assert.equal(endpoint(name,PREVIEW_ORIGIN),'fanpage-care-v1-'+name);});
test('deny arbitrary and test origin',()=>{assert.equal(allowedOrigin('https://example.com'),false);assert.throws(()=>endpoint('status','https://example.com'));assert.throws(()=>endpoint('meta-test',PRODUCTION_ORIGIN));});
test('no model API or activation in production provider',()=>{const src=readFileSync(new URL('./backend/production/provider.ts',import.meta.url),'utf8');for(const s of ['api.groq.com','CARE_GROQ_API_KEY','free_activate','reserve_cost','graph.facebook.com'])assert.ok(!src.includes(s),s);assert.ok(src.includes('live_enabled!==false'));assert.ok(src.includes('preserveApprovedDraft'));});

for(const name of ['status','operations','knowledge','provider'])test('V52 isolated route '+name,()=>{assert.equal(endpoint(name,INTEGRATED_ORIGIN),'fanpage-care-v52-'+name);});
test('V52 cannot send Meta',()=>assert.throws(()=>endpoint('meta-test',INTEGRATED_ORIGIN)));
