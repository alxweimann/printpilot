import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const tsJs=p=>ts.transpileModule(readFileSync(new URL(p,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const correctionUrl='data:text/javascript;base64,'+Buffer.from(tsJs('../src/epcCorrection.ts')).toString('base64');
const moduleJs=tsJs('../src/giroSource.ts').replace("from './epcCorrection'","from '"+correctionUrl+"'");
const {resolveGiroPayload}=await import('data:text/javascript;base64,'+Buffer.from(moduleJs).toString('base64'));
const {validateEpcQr,approvedEpcPayload}=await import(correctionUrl);
const mapping={recipient:'FirmaName',iban:'Konto',bic:'Bank',amount:'Euro',purpose:'Werbecode',reference:''};
const testRows=[
 {FirmaName:'Beispiel gGmbH',Konto:'DE89370400440532013000',Bank:'',Euro:'12.50',Werbecode:'SPENDE 1'},
 {FirmaName:'Beispiel gGmbH',Konto:'DE89370400440532013000',Bank:'',Euro:'',Werbecode:'SPENDE 2'}
];
test('different headers with manual mapping generate valid EPC and correct purpose field',()=>{
 for(const r of testRows){const out=resolveGiroPayload(r,'generate','',mapping,false,approvedEpcPayload);assert.equal(out.error,null);const parts=out.payload.split('\n');assert.equal(parts[10],r.Werbecode);assert.equal(parts[5],r.FirmaName);assert.equal(parts[6],r.Konto);assert.equal(validateEpcQr(out.payload),null);}
});
test('original data stay unchanged across different field positions',()=>{
 const rows=structuredClone(testRows);const original=JSON.stringify(rows);
 const a=rows.map(r=>resolveGiroPayload(r,'generate','',mapping,false,approvedEpcPayload));
 assert.equal(JSON.stringify(rows),original);assert.equal(a.length,2);assert.notEqual(a[0].payload,a[1].payload);
});
test('do not silently repair ambiguous payment amounts, references, IBAN or whitespace',()=>{
 for(const [field,value] of [['Euro','12,50'],['Konto','DE88370400440532013000'],['FirmaName',' Max Mustermann'],['Werbecode','Referenz\t2'],['Euro',' 12.50']]){
 const c={...testRows[0],[field]:value};
 assert.ok(resolveGiroPayload(c,'generate','',mapping,false,approvedEpcPayload).error,field);
 }
});
test('EPC source is selected explicitly, no silent default',()=>{
 const data={QRCode:'BCD\n002\n1\nSCT\n\nBeispiel gGmbH\nDE89370400440532013000\n\n\n\nWERBECODE'};
 const none=resolveGiroPayload(data,'none','QRCode',mapping,false,approvedEpcPayload);
 assert.equal(none.payload,'');assert.equal(none.error,null);
 const selected=resolveGiroPayload(data,'existing','QRCode',mapping,false,approvedEpcPayload);
 assert.equal(selected.error,null);
 assert.equal(selected.payload,data.QRCode);
 const missing=resolveGiroPayload(data,'existing','',mapping,false,approvedEpcPayload);
 assert.ok(missing.error);
});
test('large import 1293 maintains uniqueness and row-specific references',()=>{
 const records=Array.from({length:1293},(_,i)=>({ ...testRows[0],Werbecode:'REF'+i }));
 const results=records.map(r=>resolveGiroPayload(r,'generate','',mapping,false,approvedEpcPayload));
 assert.equal(results.filter(r=>r.error).length,0);
 assert.equal(new Set(results.map(r=>r.payload)).size,1293);
 for(let i=0;i<results.length;i++)assert.equal(results[i].payload.split('\n')[10],'REF'+i);
});
