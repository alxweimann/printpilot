import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../src/project.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { parseProject, matchProjectHeaders, serializeProject, duplicateProject, renameProject, projectSettingsEqual } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const profile = { format: 'adressmanager-project', version: 1, projectId: 'AM-1', title: 'Mailing', headers: ['PLZ','Name','GiroCode'], sortRules: [{id:1,field:'PLZ',direction:'asc'}], paymentMapping: {recipient:'Name',iban:'',bic:'',amount:'',purpose:'',reference:''}, epcColumn:'GiroCode', exportFileName:'Variablen.txt' };
test('project roundtrip contains settings and no recipients', () => {
  const saved = serializeProject(profile);
  assert.deepEqual(parseProject(saved), profile);
  assert.ok(!saved.includes('Max Mustermann'));
  assert.ok(!saved.includes('DE02100100109307118603'));
});
test('new source with reordered columns is accepted', () => {
  assert.equal(matchProjectHeaders(profile, ['GiroCode','Name','PLZ']).compatible, true);
});
test('changed source schema blocks reuse', () => {
  assert.equal(matchProjectHeaders(profile, ['PLZ','Name']).compatible, false);
  assert.deepEqual(matchProjectHeaders(profile, ['PLZ','Name']).missing, ['GiroCode']);
});
test('unknown properties including personal data are rejected', () => {
  assert.throws(() => parseProject(JSON.stringify({...profile, recipients:[{name:'Max Mustermann'}]})), /unerlaubte/);
});
test('invalid payment field and invalid sort field are rejected', () => {
  assert.throws(() => parseProject(JSON.stringify({...profile, paymentMapping:{...profile.paymentMapping,iban:'UNBEKANNT'}})), /Zahlungsfeld/);
  assert.throws(() => parseProject(JSON.stringify({...profile, sortRules:[{id:1,field:'UNBEKANNT',direction:'asc'}]})), /Sortierung/);
});

test('duplicate keeps mapping and changes project identity only', () => {
  const copy = duplicateProject(profile, 'AM-2', 'Mailing – Kopie');
  assert.equal(copy.projectId, 'AM-2');
  assert.equal(copy.title, 'Mailing – Kopie');
  assert.deepEqual(copy.headers, profile.headers);
  assert.deepEqual(copy.paymentMapping, profile.paymentMapping);
  assert.equal(profile.projectId, 'AM-1');
});
test('rename and dirty comparison detect changes without data', () => {
  const renamed = renameProject(profile, 'Mailing 2027');
  assert.equal(renamed.title, 'Mailing 2027');
  assert.equal(projectSettingsEqual(profile, renamed), false);
  assert.equal(projectSettingsEqual(profile, duplicateProject(profile, 'AM-3', profile.title)), true);
});

test('rejects malicious control characters in job names and field names', () => {
  assert.throws(() => parseProject(JSON.stringify({...profile, title:'Job' + String.fromCharCode(10) + 'Secret'})), /Projektkennung/);
  assert.throws(() => parseProject(JSON.stringify({...profile, headers:['Name' + String.fromCharCode(9) + 'Extra']})), /Feldschema/);
});
test('project roundtrip handles 100 mapped columns without recipients', () => {
  const headers = Array.from({length:100}, (_,i) => 'Spalte_' + i);
  const p = {...profile, headers, sortRules:[{id:1,field:headers[0],direction:'asc'}], paymentMapping:{recipient:'',iban:'',bic:'',amount:'',purpose:'',reference:''},epcColumn:''};
  const saved = serializeProject(p);
  assert.equal(parseProject(saved).headers.length, 100);
  assert.ok(!saved.includes('private record'));
});
