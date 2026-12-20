import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

const source = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
function extract(name, endMarker, args) {
  const startMarker = 'const ' + name + ' = useMemo(() => {';
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, 'Production ' + name + ' must be present');
  const body = source.slice(start + startMarker.length, end);
  const compiled = ts.transpileModule('function check(' + args + ') {' + body + '}', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function(compiled + '; return check;')();
}
const rawBytesFor = extract('exportBytes', '}, [rows, exportHeaders, sorted]);', 'rows, headers, exportHeaders, sorted, mergeHeaders, exportValue');
const rawAudit = extract('exportAudit', '}, [rows, importSnapshot, sorted, headers, exportHeaders, exportBytes]);', 'rows, importSnapshot, sorted, headers, exportHeaders, exportBytes, exportValue');
const exportHeadersFor = headers => ['AM_Datensatz_ID', ...headers];
const valuesFor = headers => record => [record.id, ...headers.map(h => record.cells[h] ?? '')];
const bytesFor = (original, headers, sorted) => rawBytesFor(original, headers, exportHeadersFor(headers), sorted, headers, valuesFor(headers));
const audit = (original, snapshot, sorted, headers, bytes) => rawAudit(original, snapshot, sorted, headers, exportHeadersFor(headers), bytes, valuesFor(headers));
const headers = ['ID','Name','Betrag','Referenz'];
const values = [['1','Anna','25,00','REF-A'],['2','Max','49,90','REF-B'],['3','Mia','35,75','REF-C']];
const rows = values.map((v,i)=>({id:'R'+(i+1),sourceRow:i+2,cells:Object.fromEntries(headers.map((h,j)=>[h,v[j]]))}));
const clone = r => ({...r,cells:{...r.cells}});
const check = (output, snapshot = values, original = rows) => audit(original,snapshot,output,headers,bytesFor(original,headers,output));
test('original passes',()=>assert.equal(check(rows),true));
test('sorting complete records passes',()=>assert.equal(check([...rows].reverse()),true));
test('missing record blocks',()=>assert.equal(check(rows.slice(1)),false));
test('duplicate record blocks',()=>assert.equal(check([rows[0],rows[0],rows[2]]),false));
test('changed amount blocks',()=>{const x=rows.map(clone);x[1].cells.Betrag='99,90';assert.equal(check(x),false);});
test('swapped payment references block',()=>{const x=rows.map(clone);[x[0].cells.Referenz,x[1].cells.Referenz]=[x[1].cells.Referenz,x[0].cells.Referenz];assert.equal(check(x),false);});
test('swapped person fields block',()=>{const x=rows.map(clone);[x[0].cells.Name,x[1].cells.Name]=[x[1].cells.Name,x[0].cells.Name];assert.equal(check(x),false);});
test('embedded tabs block byte generation',()=>{const x=rows.map(clone);x[0].cells.Name='Anna\tX';assert.equal(bytesFor(rows,headers,x),null);});
test('duplicate identical values with distinct identities pass',()=>{const x=rows.map(clone);x[1].cells={...x[0].cells};const snap=[values[0],values[0],values[2]];assert.equal(check(x,snap,x),true);});
test('identity swap with same full row values blocks',()=>{const x=rows.map(clone);[x[0].sourceRow,x[1].sourceRow]=[x[1].sourceRow,x[0].sourceRow];assert.equal(check(x),false);});
test('real output is UTF-16LE with BOM',()=>{const b=bytesFor(rows,headers,rows);assert.equal(b[0],255);assert.equal(b[1],254);assert.equal(b[2],65);assert.equal(b[3],0);});
test('modified output bytes block',()=>{const b=bytesFor(rows,headers,rows);b[10]^=1;assert.equal(audit(rows,values,rows,headers,b),false);});

test('complete mailing and payment records survive sorting and UTF-16 export', () => {
  const h = ['ID','Vorname','Nachname','PLZ','Ort','Straße','Briefanrede','Betrag','Referenz','GiroCode'];
  const v = [
    ['A','Anna','Müller','67059','Ludwigshafen','Hauptstraße 10','Sehr geehrte Frau Müller','25,00','REF-A','BCD-A'],
    ['B','Max','Meier','69115','Heidelberg','Bergstraße 2','Sehr geehrter Herr Meier','49,90','REF-B','BCD-B'],
    ['C','Mia','Schulz','68159','Mannheim','Ringstraße 7','Sehr geehrte Frau Schulz','35,75','REF-C','BCD-C']
  ];
  const original = v.map((cells,i)=>({id:'R'+i,sourceRow:i+2,cells:Object.fromEntries(h.map((key,j)=>[key,cells[j]]))}));
  const output = [original[2],original[0],original[1]];
  const bytes = bytesFor(original,h,output);
  assert.ok(bytes);
  assert.equal(audit(original,v,output,h,bytes),true);
  const text = new TextDecoder('utf-16le').decode(bytes);
  const exported = text.replace(/^\uFEFF/,'').split('\r\n').map(line=>line.split('\t'));
  assert.deepEqual(exported,[exportHeadersFor(h),[output[0].id,...v[2]],[output[1].id,...v[0]],[output[2].id,...v[1]]]);
  const swapped = output.map(clone);
  [swapped[0].cells.GiroCode,swapped[1].cells.GiroCode]=[swapped[1].cells.GiroCode,swapped[0].cells.GiroCode];
  assert.equal(audit(original,v,swapped,h,bytesFor(original,h,swapped)),false);
});

test('source row omitted from export is rejected',()=>{
  const output=[rows[0],rows[2]];
  assert.equal(check(output),false);
});
test('source row repeated in output is rejected',()=>{
  const output=[rows[0],rows[1],rows[1]];
  assert.equal(check(output),false);
});
test('different payment amount in one record is rejected',()=>{
  const output=rows.map(clone);
  output[2].cells.Betrag='0,00';
  assert.equal(check(output),false);
});
test('changed payment reference is rejected',()=>{
  const output=rows.map(clone);
  output[0].cells.Referenz='REF-X';
  assert.equal(check(output),false);
});
test('newline in a field prevents generating export bytes',()=>{
  const output=rows.map(clone);
  output[0].cells.Name='Anna\nMüller';
  assert.equal(bytesFor(rows,headers,output),null);
});
test('large reversed batch retains all complete rows',()=>{
  const h=['ID','Name','Betrag','Referenz'];
  const count=10000;
  const v=Array.from({length:count},(_,i)=>[String(i+1),'Person '+i,(i/100).toFixed(2),'REF-'+i]);
  const original=v.map((values,i)=>({id:'R'+i,sourceRow:i+2,cells:Object.fromEntries(h.map((key,j)=>[key,values[j]]))}));
  const output=[...original].reverse();
  const bytes=bytesFor(original,h,output);
  assert.ok(bytes);
  assert.equal(audit(original,v,output,h,bytes),true);
});
