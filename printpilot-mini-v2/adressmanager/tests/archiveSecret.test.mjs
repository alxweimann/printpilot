import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/archiveSecret.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {archiveCode,archiveSecret}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('sample filename gives Kg4128',()=>assert.equal(archiveCode('Kundenmailing_31-10-2026.amenc'),'Kg4128'));
test('different master passwords produce different keys',()=>assert.notEqual(archiveSecret('long-master-secret-one','Kundenmailing_31-10-2026.amenc'),archiveSecret('long-master-secret-two','Kundenmailing_31-10-2026.amenc')));
test('different dates produce different keys',()=>assert.notEqual(archiveSecret('long-master-secret-one','Kundenmailing_31-10-2026.amenc'),archiveSecret('long-master-secret-one','Kundenmailing_01-11-2026.amenc')));
test('invalid date and missing filename are rejected',()=>{assert.throws(()=>archiveCode('Kundenmailing_31-02-2026.amenc'));assert.throws(()=>archiveCode('bad.amenc'));});

test('November date uses position-wise sums 1228',()=>assert.equal(archiveCode('Kundenmailing_01-11-2026.amenc'),'Kg1228'));
