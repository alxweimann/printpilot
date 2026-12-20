import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/dataAudit.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { auditRecords } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const row = (id, sourceRow, cells) => ({ id, sourceRow, cells });

test('preserves source rows and all field values', () => {
  const cells = { Name: '  Frau  Müller ', PLZ: '01234', GiroCode: 'BCD\n002\n1\nSCT\n\nKirche\nDE02100100109307118603\n\n\nSpende' };
  const original = JSON.stringify(cells);
  const issues = auditRecords(Object.keys(cells), [row('R000001', 2, cells)]);
  assert.equal(JSON.stringify(cells), original);
  assert.ok(issues.some(x => x.code === 'double_space'));
  assert.ok(issues.some(x => x.code === 'edge_whitespace'));
  assert.ok(!issues.some(x => x.field === 'GiroCode' && x.code === 'line_break'));
});

test('flags tab, control and zero-width character without editing', () => {
  const cells = { Name: 'A\tB\u0001\u200B' };
  const codes = auditRecords(['Name'], [row('R1', 5, cells)]).map(x => x.code);
  assert.ok(codes.includes('tab'));
  assert.ok(codes.includes('control'));
  assert.ok(codes.includes('invisible'));
  assert.equal(cells.Name, 'A\tB\u0001\u200B');
});

test('identical full records flagged but same address with different GiroCode not flagged', () => {
  const headers = ['Adresse', 'GiroCode'];
  const rows = [row('R1', 2, { Adresse: 'Hauptstr. 1', GiroCode: 'A' }), row('R2', 3, { Adresse: 'Hauptstr. 1', GiroCode: 'B' }), row('R3', 4, { Adresse: 'Hauptstr. 1', GiroCode: 'A' })];
  const dupes = auditRecords(headers, rows).filter(x => x.code === 'possible_duplicate');
  assert.equal(dupes.length, 1);
  assert.equal(dupes[0].sourceRow, 4);
  assert.equal(dupes[0].rowId, 'R3');
});

test('double and triple line breaks are flagged but protected EPC lines are not', () => {
  const lf = String.fromCharCode(10);
  const address = ['Firma', '', 'Abteilung'].join(lf);
  const epc = ['BCD', '002', '1', 'SCT', '', 'Kirche', 'DE02100100109307118603'].join(lf);
  const cells = { AdressierungZeile1: address, GiroCode: epc };
  const issues = auditRecords(Object.keys(cells), [row('R1', 2, cells)]);
  assert.ok(issues.some(x => x.field === 'AdressierungZeile1' && x.code === 'multiple_line_breaks'));
  assert.ok(!issues.some(x => x.field === 'GiroCode' && x.code === 'multiple_line_breaks'));
  assert.equal(cells.AdressierungZeile1, address);
});

test('Unicode names and leading-zero postal codes are not modified', () => {
  const cells = {Name:'Müller-Öztürk',PLZ:'01234',Ort:'Saarlouis'};
  const original = structuredClone(cells);
  const issues = auditRecords(Object.keys(cells), [row('R100', 2, cells)]);
  assert.deepEqual(cells, original);
  assert.ok(!issues.some(x => x.severity === 'error'));
});
test('large batches retain original source row references', () => {
  const rows = Array.from({length:1500}, (_,i) => row('R' + i, i + 2, {Name:'Person ' + i,PLZ:String(i % 99999).padStart(5,'0')}));
  const before = JSON.stringify(rows);
  auditRecords(['Name','PLZ'], rows);
  assert.equal(JSON.stringify(rows), before);
  assert.equal(rows[1499].sourceRow, 1501);
});

test('Excel #REF! is a cell error, never a false duplicate (source row 229)', () => {
  const headers = ['Name', 'Dublette', 'Straße', 'PLZ'];
  const original = { Name: 'Ursula Kraus', Dublette: '#REF!', Straße: 'Goethestraße 4', PLZ: '68161' };
  const duplicate = { ...original };
  const before = JSON.stringify([original, duplicate]);
  const issues = auditRecords(headers, [row('R000228', 229, original), row('R000229', 230, duplicate)]);
  const errors = issues.filter(x => x.code === 'excel_cell_error');
  assert.equal(errors.length, 2);
  assert.equal(errors[0].sourceRow, 229);
  assert.equal(errors[0].field, 'Dublette');
  assert.equal(errors[0].severity, 'warning');
  assert.equal(errors[0].original, '#REF!');
  assert.equal(issues.filter(x => x.code === 'possible_duplicate').length, 0);
  assert.equal(JSON.stringify([original, duplicate]), before);
});
test('other Excel error codes are reported individually, non-errors and real duplicates unaffected', () => {
  const headers = ['Name', 'Status'];
  const issues = auditRecords(headers, [
    row('R1', 2, { Name: 'Verein A', Status: 'OK' }),
    row('R2', 3, { Name: 'Verein A', Status: 'OK' }),
    row('R3', 4, { Name: 'Verein B', Status: '#DIV/0!' }),
    row('R4', 5, { Name: 'Verein C', Status: '#VALUE!' }),
    row('R5', 6, { Name: 'Verein D', Status: 'Hinweis #REF! im Text' })
  ]);
  assert.equal(issues.filter(x => x.code === 'possible_duplicate').length, 1);
  assert.deepEqual(issues.filter(x => x.code === 'excel_cell_error').map(x => x.sourceRow), [4,5]);
});

test('non-helper Excel error in a print field stays blocking', () => {
  const issues = auditRecords(['Name', 'PLZ'], [row('R000001', 229, { Name: 'Firma', PLZ: '#REF!' })]);
  assert.equal(issues.filter(x => x.code === 'excel_cell_error').length, 1);
  assert.equal(issues.find(x => x.code === 'excel_cell_error').severity, 'error');
});
