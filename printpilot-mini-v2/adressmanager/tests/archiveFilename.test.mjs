import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/archiveFilename.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {makeArchiveFilename}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('source name and local date form filename',()=>{assert.equal(makeArchiveFilename('Kundenmailing.xlsx',new Date(2026,9,31)),'Kundenmailing_31-10-2026.amenc');});
test('unsafe filename characters are sanitized',()=>{assert.equal(makeArchiveFilename('Kunden:Mailing?.csv',new Date(2026,0,2)),'Kunden_Mailing__02-01-2026.amenc');});
