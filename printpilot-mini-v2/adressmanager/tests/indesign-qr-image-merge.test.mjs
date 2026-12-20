import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

const source = readFileSync(new URL('../src/indesignQrMerge.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { attachGirocodeImages } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const ids = ['R000001','R000002','R000003'];
const paths = ids.map(id => 'QR/' + id + '.png');
function utf16(text) {
 const b = new Uint8Array(text.length * 2);
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);b[2*i]=c&255;b[2*i+1]=c>>>8;}
 return b;
}
const data = () => utf16('\uFEFFAM_Datensatz_ID\tName\tBetrag\r\nR000001\tAnna\t25\r\nR000002\tMax\t49\r\nR000003\tMia\t35');
const lines = b => new TextDecoder('utf-16le').decode(b).replace(/^\uFEFF/,'').split('\r\n').map(line=>line.split('\t'));
test('one data source links every QR PNG to its complete record',()=>{
 const output=lines(attachGirocodeImages(data(),ids,paths));
 assert.deepEqual(output[0],['AM_Datensatz_ID','Name','Betrag','@GiroCode']);
 assert.deepEqual(output.slice(1),[['R000001','Anna','25','QR/R000001.png'],['R000002','Max','49','QR/R000002.png'],['R000003','Mia','35','QR/R000003.png']]);
});
test('source bytes stay untouched',()=>{
 const original=data(),copy=original.slice();
 attachGirocodeImages(original,ids,paths);
 assert.deepEqual(original,copy);
});
test('swapped image paths fail closed',()=>{
 assert.throws(()=>attachGirocodeImages(data(),ids,[paths[1],paths[0],paths[2]]),/Bildpfad/);
});
test('missing, duplicate or extra paths fail closed',()=>{
 assert.throws(()=>attachGirocodeImages(data(),ids,paths.slice(1)),/unvollständig/);
 assert.throws(()=>attachGirocodeImages(data(),ids,[paths[0],paths[0],paths[2]]),/Bildpfad/);
 assert.throws(()=>attachGirocodeImages(data(),[...ids,'R000004'],[...paths,'QR/R000004.png']),/Datensatzanzahlen/);
});
test('mismatched order, malformed bytes or ID fail closed',()=>{
 assert.throws(()=>attachGirocodeImages(data(),[ids[1],ids[0],ids[2]],paths),/Bildpfad/);
 assert.throws(()=>attachGirocodeImages(new Uint8Array([1,2]),ids,paths),/BOM/);
 assert.throws(()=>attachGirocodeImages(data(),['../bad',ids[1],ids[2]],paths),/Bildpfad/);
});
test('an existing user @GiroCode field must never be silently overwritten',()=>{
 const original=utf16('\uFEFFAM_Datensatz_ID\t@GiroCode\r\nR000001\toriginal');
 assert.throws(()=>attachGirocodeImages(original,['R000001'],['QR/R000001.png']),/unzulässige Felder/);
});
test('UTF-16LE BOM is retained',()=>{
 const out=attachGirocodeImages(data(),ids,paths);
 assert.equal(out[0],255);assert.equal(out[1],254);
});
