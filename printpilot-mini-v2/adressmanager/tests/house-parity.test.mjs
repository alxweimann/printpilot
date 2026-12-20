import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
const source = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const sorter = source.slice(source.indexOf('const sortValue = '), source.indexOf('function App()'));
const javascript = ts.transpileModule(sorter, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const { sortValue } = new Function(javascript + ';return {sortValue};')();
const row = (num,id) => ({id,sourceRow:id,cells:{'Straße':'Hauptstraße','HNr.':num,Referenz:'REF-'+id}});
const compare=(a,b,field)=>sortValue(a,field,'HNr.').localeCompare(sortValue(b,field,'HNr.'),'de',{numeric:true,sensitivity:'base'});
test('optional even odd grouping uses separate HNr. column and keeps entire records',()=>{
 const rows=[row('3',1),row('4a',2),row('7',3),row('10',4)];
 const parity=[...rows].sort((a,b)=>compare(a,b,'__parity')||compare(a,b,'HNr.'));
 assert.deepEqual(parity.map(x=>x.id),[1,3,2,4]);
 const normal=[...rows].sort((a,b)=>compare(a,b,'HNr.'));
 assert.deepEqual(normal.map(x=>x.id),[1,2,3,4]);
 assert.equal(parity.every(x=>x.cells.Referenz==='REF-'+x.id),true);
});
test('non-numeric values are blocked by explicit parity validation',()=>{
 assert.equal(sortValue(row('OG 4',1),'__parity','HNr.'),'2');
 assert.equal(sortValue(row('12/1',2),'__parity','HNr.'),'1');
 assert.match(source,/const ambiguous = rows.filter\(r => sortRules.some\(rule => rule.field === '__parity'\)/);
});
test('source columns remain untouched and do not undergo address parsing',()=>{
 assert.doesNotMatch(source,/streetParts|__number/);
 assert.match(source,/const streetNameKey = /);
 assert.match(source,/field === '__street_name'/);
 assert.match(source,/const sortOptions = \[\.\.\.headers.map\(h => \(\{ value: h, label: h \}\)\)/);
});
test('production QR rendering uses a transparent PNG background',()=>{
 assert.match(source,/color: \{ dark: '#000000ff', light: '#00000000' \}/);
});
