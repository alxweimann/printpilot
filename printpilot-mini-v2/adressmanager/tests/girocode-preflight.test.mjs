import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

async function fromSource(path) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  return js;
}
// Resolve the two TS modules by transpiling and replacing the sole local dependency.
const epc=await fromSource('../src/epcCorrection.ts');
const epcUrl='data:text/javascript;base64,'+Buffer.from(epc).toString('base64');
const preflight=(await fromSource('../src/girocodePreflight.ts')).replace("from './epcCorrection'", "from '"+epcUrl+"'");
const {checkGiroCodes}=await import('data:text/javascript;base64,'+Buffer.from(preflight).toString('base64'));
const base=['BCD','002','1','SCT','','Max Mustermann','DE89370400440532013000','','','','Spende'].join('\n');
const rows=[{id:'R000001',sourceRow:2,epc:base},{id:'R000002',sourceRow:3,epc:base.replace('Spende','Beitrag')}];
test('checks all GiroCodes independently and preserves source',()=>{
 const copy=JSON.stringify(rows);const result=checkGiroCodes(rows,false);
 assert.deepEqual({total:result.total,valid:result.valid,invalid:result.invalid},{total:2,valid:2,invalid:0});
 assert.equal(JSON.stringify(rows),copy);
});
test('bad IBAN, whitespace-only fields, missing EPC, duplicate ID fail closed',()=>{
 const input=[
  rows[0],
  {id:'R000002',sourceRow:3,epc:base.replace('DE89','DE88')},
  {id:'R000003',sourceRow:4,epc:base.replace('Spende','').replace('\n\n\n','\n \n\n')},
  {id:'R000004',sourceRow:5,epc:''},
  {id:'R000004',sourceRow:6,epc:base}
 ];
 const x=checkGiroCodes(input,false);
 assert.equal(x.total,5);
 assert.equal(x.invalid,4);
 assert.ok(x.issues.some(issue=>issue.reason.includes('IBAN')));
 assert.ok(x.issues.some(issue=>issue.reason.includes('Betrag')));
 assert.ok(x.issues.some(issue=>issue.reason.includes('Zeilenanzahl')));
 assert.ok(x.issues.some(issue=>issue.reason.includes('doppelte')));
});
test('whitespace placeholders become valid only with explicit confirmation',()=>{
 const fixable=base.replace('\n\n\nSpende','\n \n \nSpende');
 const rec=[{id:'R000005',sourceRow:7,epc:fixable}];
 const unapproved=checkGiroCodes(rec,false);
 assert.equal(unapproved.invalid,1);
 assert.equal(unapproved.issues[0].fixable,true);
 assert.equal(unapproved.proposedChanges,2);
 assert.equal(unapproved.affectedRecords,1);
 assert.equal(checkGiroCodes(rec,true).invalid,0);
});
test('thousand-record batch keeps association and counts all defects',()=>{
 const batch=Array.from({length:1293},(_,i)=>({
  id:'R'+String(i+1).padStart(6,'0'),sourceRow:i+2,
  epc:i===1292?base.replace('DE89','DE00'):base.replace('Spende','Referenz '+i)
 }));
 const result=checkGiroCodes(batch,true);
 assert.equal(result.total,1293);
 assert.equal(result.invalid,1);
 assert.equal(result.issues[0].rowId,'R001293');
 assert.equal(result.issues[0].sourceRow,1294);
});
