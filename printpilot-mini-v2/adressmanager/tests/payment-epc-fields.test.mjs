import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/payment.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseEpc}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('correct EPC positions: amount, structured reference and unstructured remittance',()=>{
 const common=['BCD','002','1','SCT','','Verein Alpha','DE89370400440532013000','EUR12.50',''];
 const free=[...common,'','WERBECODE-123'].join('\n');
 assert.deepEqual(parseEpc(free),{bic:'',recipient:'Verein Alpha',iban:'DE89370400440532013000',amount:'12.50',reference:'',purpose:'WERBECODE-123'});
 const structured=[...common,'RF18539007547034',''].join('\n');
 assert.deepEqual(parseEpc(structured),{bic:'',recipient:'Verein Alpha',iban:'DE89370400440532013000',amount:'12.50',reference:'RF18539007547034',purpose:'RF18539007547034'});
});
