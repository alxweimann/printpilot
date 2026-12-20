import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const src=readFileSync(new URL('../src/mailingSequence.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {addMailingSequence}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const encode=value=>{const out=new Uint8Array(value.length*2);for(let i=0;i<value.length;i++){const v=value.charCodeAt(i);out[i*2]=v&255;out[i*2+1]=v>>>8;}return out;};
const decode=bytes=>new TextDecoder('utf-16le',{ignoreBOM:true}).decode(bytes);
function sample(ids,header='AM_Datensatz_ID\tName',names=ids.map((x,i)=>'Name '+i)){
 return encode('\uFEFF'+[header,...ids.map((id,i)=>id+'\t'+names[i])].join('\r\n'));
}
test('generates numbered field *1*, *2*, *3* in sorted record order',()=>{
 const ids=['R000003','R000001','R000002'];
 const input=sample(ids);
 const before=input.slice();
 const result=decode(addMailingSequence(input,ids)).slice(1).split('\r\n').map(x=>x.split('\t'));
 assert.deepEqual(result,[['AM_Datensatz_ID','Name','AM_Nummerierung'],['R000003','Name 0','*1*'],['R000001','Name 1','*2*'],['R000002','Name 2','*3*']]);
 assert.deepEqual(input,before);
});
test('number stays tied to one record for a two-page document',()=>{
 const ids=Array.from({length:1293},(_,i)=>'R'+String(i+1).padStart(6,'0'));
 const lines=decode(addMailingSequence(sample(ids),ids)).slice(1).split('\r\n').map(x=>x.split('\t'));
 assert.equal(lines.length,1294);
 assert.equal(lines[1][2],'*1*');assert.equal(lines[2][2],'*2*');assert.equal(lines[1293][2],'*1293*');
 // InDesign places one record per two-sided letter; it does not use page numbers.
 assert.equal(lines[2][0],'R000002');
});
test('works with added InDesign @GiroCode image column',()=>{
 const ids=['R000001','R000002'];
 const source=encode('\uFEFFAM_Datensatz_ID\tName\t@GiroCode\r\nR000001\tAnna\tQR/R000001.png\r\nR000002\tBen\tQR/R000002.png');
 const out=decode(addMailingSequence(source,ids));
 assert.ok(out.includes('QR/R000001.png\t*1*'));
 assert.ok(out.includes('QR/R000002.png\t*2*'));
});
test('rejects source id mismatch, duplicate id, malformed row and existing generated column',()=>{
 const ids=['R000001','R000002'];
 assert.throws(()=>addMailingSequence(sample(ids),[ids[1],ids[0]]),/Datensatzreihenfolge/);
 assert.throws(()=>addMailingSequence(sample(ids),[ids[0],ids[0]]),/doppelte/);
 assert.throws(()=>addMailingSequence(encode('\uFEFFAM_Datensatz_ID\tName\r\nR000001'),[ids[0]]),/Datensätze oder Spalten/);
 assert.throws(()=>addMailingSequence(sample([ids[0]],'AM_Datensatz_ID\tAM_Nummerierung'),[ids[0]]),/Datensätze oder Spalten/);
});
test('enforces UTF-16LE BOM and unique original source fields',()=>{
 assert.throws(()=>addMailingSequence(new Uint8Array([1,2]),['R000001']),/UTF-16LE/);
});
