import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
const slice=source.slice(source.indexOf('const sortValue = '),source.indexOf('function App()'));
const compiled=ts.transpileModule(slice,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const {sortValue,effectiveSortRules}=new Function(compiled+';return {sortValue,effectiveSortRules};')();
const rules=[{id:1,field:'PLZ',direction:'asc'},{id:2,field:'Ort',direction:'asc'},{id:3,field:'Straße',direction:'asc'}];
const row=(i,n,s='Altheimer Str.')=>({sourceRow:i+1,id:'R'+String(i).padStart(6,'0'),cells:{'PLZ':'67000','Ort':'Ludwigshafen','Straße':s,'Eigene Nummer':n,'GiroCode':'PAY'+i,'Briefanrede':'Hallo '+i}});
const records=[row(1,'1'),row(2,'3'),row(3,'4'),row(4,'5'),row(5,'2')];
const sort=(mode,items=records)=>{
 const applied=[...rules, ...(mode==='odd_even'?[{id:4,field:'__parity',direction:'asc'}]:[]),{id:5,field:'Eigene Nummer',direction:'asc'}];
 return [...items].sort((a,b)=>{for(const criterion of applied){const cmp=sortValue(a,criterion.field,'Eigene Nummer').localeCompare(sortValue(b,criterion.field,'Eigene Nummer'),'de',{numeric:true,sensitivity:'base'});if(cmp)return criterion.direction==='desc'?-cmp:cmp;}return a.sourceRow-b.sourceRow;});
};
test('manually selected custom column sorts naturally in standard mode',()=>{
 const result=sort('standard');
 assert.deepEqual(result.map(x=>x.cells['Eigene Nummer']),['1','2','3','4','5']);
 assert.deepEqual(result.map(x=>x.cells.GiroCode),['PAY1','PAY5','PAY2','PAY3','PAY4']);
});
test('same custom column sorts odd before even within the street',()=>{
 const result=sort('odd_even');
 assert.deepEqual(result.map(x=>x.cells['Eigene Nummer']),['1','3','5','2','4']);
 assert.deepEqual(result.map(x=>x.cells.Briefanrede),['Hallo 1','Hallo 2','Hallo 4','Hallo 5','Hallo 3']);
});
test('different streets stay grouped and no input data change',()=>{
 const before=JSON.stringify(records);
 const result=sort('odd_even',[row(1,'4','B'),row(2,'5','A'),row(3,'2','A'),row(4,'1','B')]);
 assert.deepEqual(result.map(x=>[x.cells.Straße,x.cells['Eigene Nummer']]),[['A','5'],['A','2'],['B','1'],['B','4']]);
 assert.equal(JSON.stringify(records),before);
});
test('legacy parity rules and no manual selection remain supported',()=>{
 const legacy=[...rules,{id:4,field:'Eigene Nummer',direction:'asc'},{id:5,field:'__parity',direction:'asc'}];
 assert.deepEqual(effectiveSortRules(legacy,'Straße','Eigene Nummer','odd_even').map(x=>x.field),['PLZ','Ort','Straße','Eigene Nummer','__parity']);
 assert.equal(effectiveSortRules(rules,'Straße','', 'none'),rules);
});

test('unrelated old criteria cannot break street groups',()=>{
 const legacy=[{id:10,field:'Name',direction:'asc'},...rules];
 const effective=effectiveSortRules(legacy,'Straße','Eigene Nummer','odd_even');
 assert.deepEqual(effective.map(x=>x.field),['Name','PLZ','Ort','Straße']);
});
