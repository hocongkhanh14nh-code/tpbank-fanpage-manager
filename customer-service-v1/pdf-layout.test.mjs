import test from 'node:test';import assert from 'node:assert/strict';import {pageGeometry,requiresStructuredReview,sourceHashMatches} from './pdf-layout.mjs';
const v={width:600,height:800,convertToViewportPoint:(x,y)=>[x,800-y]};
const item=(str,x,y)=>({str,transform:[9,0,0,9,x,y],width:20,height:9});
test('sparse cells retain independent x and row coordinates',()=>{const p=pageGeometry([item('6.00',450,600),item('12 tháng',40,600),item('0.00',200,600),item('-',300,580)],v,1);assert.deepEqual(p.rows[0].cells.map(c=>[c.x,c.text]),[[40,'12 tháng'],[200,'0.00'],[450,'6.00']]);assert.equal(p.rows[1].cells[0].text,'-');assert.equal(p.rows[0].y,200);assert.equal(p.reviewOnly,true);});
test('split headers stay independent',()=>{const p=pageGeometry([item('A',100,700),item('B',100,690)],v,1);assert.equal(p.rows.length,2);});
test('no text, broken geometry and excessive bounds are blocked',()=>{assert.throws(()=>pageGeometry([],v,1));assert.throws(()=>pageGeometry([item('A',NaN,12)],v,1));assert.throws(()=>pageGeometry([item('A',900,12)],v,1));});
test('restricted PDF categories fail closed, other formats unchanged',()=>{for(const c of ['loan_rate','loan_duration','deposit_rate','promo_rate','installment','fee'])assert.equal(requiresStructuredReview('pdf',c),true);assert.equal(requiresStructuredReview('docx','loan_rate'),false);assert.equal(requiresStructuredReview('pdf','product'),false);});
test('exact original bytes required',()=>{assert.equal(sourceHashMatches('a'.repeat(64),'a'.repeat(64)),true);assert.equal(sourceHashMatches('a'.repeat(64),'b'.repeat(64)),false);assert.equal(sourceHashMatches('',''),false);});

import {cellEvidence} from './pdf-layout.mjs';
const pg=pageGeometry([item('5.50',450,600),item('12 tháng',40,600),item('Cuối kỳ',450,700),item('Điều kiện áp dụng',40,500),item('-',300,580),item('0.00',200,600)],v,1);
test('manual evidence retains source fragments and review lock',()=>{const e=cellEvidence(pg,{value:0,row:[1],column:[2],conditions:[3]});assert.equal(e.value.text,'5.50');assert.equal(e.row[0].text,'12 tháng');assert.equal(e.source_conflict,true);assert.equal(e.review_only,true);});
test('zero distinct from blank/dash and no implicit headers or conditions',()=>{assert.equal(cellEvidence(pg,{value:5,row:[1],column:[2],conditions:[3]}).value.text,'0.00');for(const s of [{value:4,row:[1],column:[2],conditions:[3]},{value:0,row:[],column:[2],conditions:[3]},{value:0,row:[1],column:[2],conditions:[]},{value:0,row:[0],column:[2],conditions:[3]},{value:0,row:[999],column:[2],conditions:[3]}])assert.equal(cellEvidence(pg,s),null);});
