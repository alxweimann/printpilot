import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source=readFileSync(new URL('../src/epcCorrection.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {proposeEpcServiceCorrection,approvedEpcPayload,validateEpcQr}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const base=['BCD','001','1','SCT ','MANSDE66XXX','Evangelische Kirche Mannheim','DE44670505050039003007','','','WERBECODE',''].join('\n');
test('requires explicit approval and changes exclusively line four',()=>{
  assert.equal(proposeEpcServiceCorrection(base)?.before,'SCT ');
  assert.equal(proposeEpcServiceCorrection(base)?.after,'SCT');
  assert.equal(approvedEpcPayload(base,false),base);
  const updated=approvedEpcPayload(base,true);
  assert.equal(updated.split('\n')[3],'SCT');
  assert.deepEqual(updated.split('\n').filter((_,i)=>i!==3),base.split('\n').filter((_,i)=>i!==3));
  assert.equal(validateEpcQr(base),'EPC-Steuerfelder');
  assert.equal(validateEpcQr(updated),null);
});
test('no unapproved normalization, including trailing spaces in beneficiary or purpose',()=>{
  const source=base.replace('Mannheim','Mannheim ').replace('WERBECODE','WERBECODE ');
  const changed=approvedEpcPayload(source,true);
  assert.equal(changed.split('\n')[5],'Evangelische Kirche Mannheim ');
  assert.equal(changed.split('\n')[9],'WERBECODE ');
});
test('CRLF retained byte-for-byte apart from service marker',()=>{
  const raw=base.replaceAll('\n','\r\n');
  assert.equal(approvedEpcPayload(raw,true),raw.replace('SCT ','SCT'));
});
test('malformed control value is not silently corrected',()=>{
  const malformed=base.replace('SCT ','OTHER ');
  assert.equal(proposeEpcServiceCorrection(malformed),null);
  assert.equal(approvedEpcPayload(malformed,true),malformed);
  assert.equal(validateEpcQr(malformed),'EPC-Steuerfelder');
});
test('all 1293 independent records remain linked to their own payment payload',()=>{
  const rows=Array.from({length:1293},(_,i)=>({id:'R'+String(i+1).padStart(6,'0'),epc:base.replace('WERBECODE','REF-'+i)}));
  const copy=[...rows].reverse().map(x=>({id:x.id,epc:approvedEpcPayload(x.epc,true)}));
  assert.equal(new Set(copy.map(x=>x.id)).size,1293);
  for(const item of copy){const original=rows.find(x=>x.id===item.id);assert.equal(item.epc,original.epc.replace('SCT ','SCT'));assert.equal(validateEpcQr(item.epc),null)}
});
