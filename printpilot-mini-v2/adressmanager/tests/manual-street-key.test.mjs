import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
const snippet=source.slice(source.indexOf('const streetNameKey = '),source.indexOf('/** The active house-number mode'));
const compiled=ts.transpileModule(snippet,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const {streetNameKey,sortValue}=new Function(compiled+';return {streetNameKey,sortValue};')();
const entries=[
['Adelsheimer Straße 4','4','R000003'],['Adelsheimer Straße 4','4','R001201'],
['Adelsheimer Straße 5','5','R000088'],['Adelsheimer Straße 11','11','R000596'],
['Adelsheimer Straße 15','15','R000518'],['Adelsheimer Straße 18','18','R000696'],
['Adelsheimer Straße 20','20','R000853'],['Adelsheimer Straße 20A','20','R000442'],
['Adelsheimer Straße 21','21','R000809'],['Adelsheimer Straße 22','22','R000816'],
['Adelsheimer Straße 25','25','R001169'],['Adelsheimer Straße 28','28','R000919']
];
const rows=entries.map(([street,house,id],i)=>({sourceRow:i+2,id,cells:{PlzOrt:'68259 Mannheim',Strasse:street,HsNr:house,GiroCode:'BCD'+id,Anrede:'Hallo '+id}}));
const fields=['PlzOrt','__street_name','__parity','HsNr'];
const ordered=[...rows].sort((a,b)=>{
 for(const field of fields){
  const c=sortValue(a,field,'HsNr','Strasse').localeCompare(sortValue(b,field,'HsNr','Strasse'),'de',{numeric:true,sensitivity:'base'});
  if(c)return c;
 }
 return a.sourceRow-b.sourceRow;
});
test('actual photographed address rows group odds first per street',()=>{
 assert.deepEqual(ordered.map(row=>row.cells.HsNr),['5','11','15','21','25','4','4','18','20','20','22','28']);
 assert.deepEqual(ordered.slice(0,5).map(row=>row.id),['R000088','R000596','R000518','R000809','R001169']);
});
test('temporarily stripped street never changes source records or payments',()=>{
 assert.equal(streetNameKey('Adelsheimer Straße 20A','20'),'Adelsheimer Straße');
 assert.equal(streetNameKey('Adelsheimer Straße 4','4'),'Adelsheimer Straße');
 assert.equal(streetNameKey('Adelsheimer Straße 20A','20a'),'Adelsheimer Straße');
 assert.deepEqual(rows[7].cells,{PlzOrt:'68259 Mannheim',Strasse:'Adelsheimer Straße 20A',HsNr:'20',GiroCode:'BCDR000442',Anrede:'Hallo R000442'});
});
test('ambiguous or conflicting street/house number cannot be silently normalized',()=>{
 for(const [street,house] of [['Adelsheimer Straße 14','4'],['Adelsheimer Straße 20A','2'],['Adelsheimer Straße','20'],['Adelsheimer Straße 40','4'],['Adelsheimer Straße 20-22','20'],['','4'],['Adelsheimer Straße 4','']]){
  assert.equal(streetNameKey(street,house),null,street+' / '+house);
 }
});
test('different street names stay distinct even with overlapping house numbers',()=>{
 assert.notEqual(streetNameKey('Adelsheimer Straße 4','4'),streetNameKey('Altheimer Straße 4','4'));
});
