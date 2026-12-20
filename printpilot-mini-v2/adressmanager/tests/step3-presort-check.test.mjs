import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');

test('automatic review uses full import-integrity gate, not visual success alone',()=>{
 assert.match(source,/const importReady = valid && !unsafe;/);
 assert.match(source,/importReady \? 'check-ok' : 'check-error'/);
 assert.match(source,/importReady \? '✓ Import und Datenformat geprüft'/);
 assert.match(source,/valid \? 'Datensätze vollständig – Exportformat benötigt Klärung'/);
 assert.doesNotMatch(source,/Alles richtig zugeordnet\?/);
});

test('automatic default sort still fails closed on missing or unsafe sorting',()=>{
 assert.match(source,/const defaultRules = \(headers: string\[\]\): SortRule\[\] =>/);
 assert.match(source,/const sortBlocked = sortRules.length === 0/);
 assert.match(source,/sortRules.length > 10/);
 assert.match(source,/const reportReady = valid && exportAudit && originalFileAudit && !unsafe && !sortBlocked/);
 assert.match(source,/Die Standardsortierung wird, soweit passende Spalten vorhanden sind, automatisch eingerichtet/);
});

test('operator is not asked to validate QR technical contents manually',()=>{
 assert.match(source,/Keine manuelle GiroCode-Prüfung nötig/);
 assert.match(source,/assertGiroCodePng\(pngBytes, payload, row.id\)/);
});
