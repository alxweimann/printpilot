import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

const source=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
const slice=source.slice(source.indexOf('const sortValue = '),source.indexOf('function App()'));
const compiled=ts.transpileModule(slice,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const {sortValue,effectiveSortRules}=new Function(compiled+';return {sortValue,effectiveSortRules};')();
const criterion=(id,field,direction='asc')=>({id,field,direction});
const originalRules=[criterion(1,'PLZ'),criterion(2,'Ort'),criterion(3,'Straße'),criterion(4,'__parity'),criterion(5,'Hausnummer')];
const sort=(sourceRows,rules)=>{
 const applied=effectiveSortRules(rules,'Straße','Hausnummer',rules.some(r=>r.field==='__parity')?'odd_even':'none');
 return [...sourceRows].sort((a,b)=>{
  for(const rule of applied){
   const cmp=sortValue(a,rule.field,'Hausnummer').localeCompare(sortValue(b,rule.field,'Hausnummer'),'de',{numeric:true,sensitivity:'base'});
   if(cmp)return rule.direction==='desc'?-cmp:cmp;
  }
  return a.sourceRow-b.sourceRow;
 });
};
const row=(id,street,number,plz='67000',ort='Ludwigshafen')=>({id:'R'+String(id).padStart(6,'0'),sourceRow:id+1,cells:{PLZ:plz,Ort:ort,Straße:street,Hausnummer:number,Referenz:'REF-'+id,GiroCode:'BCD'+id,Briefanrede:'Hallo '+id}});
test('reported Altheimer Straße 1,3,4,5 becomes 1,3,5,4',()=>{
 const rows=[row(1,'Altheimer Str.','1'),row(2,'Altheimer Str.','3'),row(3,'Altheimer Str.','4'),row(4,'Altheimer Str.','5')];
 const sorted=sort(rows,originalRules);
 assert.deepEqual(sorted.map(r=>r.cells.Hausnummer),['1','3','5','4']);
 assert.deepEqual(sorted.map(r=>r.cells.Referenz),['REF-1','REF-2','REF-4','REF-3']);
});
test('street remains grouped and separates odd/even within each street',()=>{
 const rows=[row(1,'B Straße','4'),row(2,'A Straße','8'),row(3,'A Straße','7'),row(4,'B Straße','3'),row(5,'A Straße','2'),row(6,'B Straße','1'),row(7,'A Straße','5')];
 assert.deepEqual(sort(rows,originalRules).map(r=>[r.cells.Straße,r.cells.Hausnummer]),[
 ['A Straße','5'],['A Straße','7'],['A Straße','2'],['A Straße','8'],
 ['B Straße','1'],['B Straße','3'],['B Straße','4']
 ]);
});
test('parity is moved after street and before number regardless of old settings',()=>{
 assert.deepEqual(effectiveSortRules(originalRules,'Straße','Hausnummer','odd_even').map(r=>r.field),['PLZ','Ort','Straße','__parity','Hausnummer']);
 assert.deepEqual(effectiveSortRules([criterion(1,'PLZ'),criterion(2,'Hausnummer'),criterion(3,'__parity')],'Straße','Hausnummer','odd_even').map(r=>r.field),['PLZ','Hausnummer','__parity']);
});
test('ordinary sorting without selected parity keeps existing rule order and original data',()=>{
 const rules=[criterion(1,'Straße'),criterion(2,'Hausnummer')];
 assert.equal(effectiveSortRules(rules,'Straße','Hausnummer'),rules);
 const input=[row(1,'A','4'),row(2,'A','3'),row(3,'A','5')];
 const output=sort(input,rules);
 assert.deepEqual(output.map(x=>x.cells.Hausnummer),['3','4','5']);
 assert.deepEqual(input.map(x=>x.cells.Referenz),['REF-1','REF-2','REF-3']);
});
test('house number suffixes remain naturally sorted and a descending parity setting can reverse groups',()=>{
 const input=[row(1,'A','4a'),row(2,'A','11'),row(3,'A','3'),row(4,'A','4')];
 assert.deepEqual(sort(input,originalRules).map(x=>x.cells.Hausnummer),['3','11','4','4a']);
 const reversed=originalRules.map(r=>r.field==='__parity'?{...r,direction:'desc'}:r);
 assert.deepEqual(sort(input,reversed).map(x=>x.cells.Hausnummer),['4','4a','3','11']);
});
