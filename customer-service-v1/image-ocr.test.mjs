import test from 'node:test';
import assert from 'node:assert/strict';
import {validateImageFile,analyzeOcr} from './image-ocr.mjs';
test('image format and size guard',()=>{assert.equal(validateImageFile({name:'qa.png',type:'image/png',size:200}),true);for(const f of [{name:'a.svg',size:100},{name:'a.png',size:2},{name:'a.png',size:2097153},{name:'a.png',type:'text/html',size:200}])assert.throws(()=>validateImageFile(f));});
test('analysis reports low confidence and financial numbers without inventing text',()=>{const a=analyzeOcr({text:'QR thanh toán\nLãi suất 5%',confidence:72,blocks:[{}],lines:[{text:'Lãi suất 5%',confidence:65}]});assert.equal(a.confidence,72);assert.equal(a.lines,2);assert.equal(a.blocks,1);assert.equal(a.lowLines.length,1);assert.equal(a.warnings.length,2);});
