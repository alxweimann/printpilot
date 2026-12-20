import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/epcCorrection.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {proposeEpcOptionalWhitespaceCorrections,proposeEpcCorrections,approvedEpcPayload,validateEpcQr,formatEpcForQr}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const screen=['BCD','001','1','SCT','MANSDE66XXX','Evangelische Kirche Mannheim','DE44670505050039003007',' ',' ',' ','Spende für Petrus Wohnzimmer 541507-2872-33079'].join('\r\n');
test('scanned screenshot EPC is rejected for three whitespace-only optional fields',()=>{
 assert.match(validateEpcQr(screen),/Betrag oder Leerzeichen/);
 const proposals=proposeEpcOptionalWhitespaceCorrections(screen);
 assert.deepEqual(proposals.map(x=>x.line),[8,9,10]);
 assert.deepEqual(proposals.map(x=>[x.before,x.after]),[[' ',''],[' ',''],[' ','']]);
});
test('original payload remains byte-identical without approval',()=>{
 assert.equal(approvedEpcPayload(screen,false),screen);
});
test('approved correction preserves beneficiary IBAN reference and CRLF',()=>{
 const fixed=approvedEpcPayload(screen,true);
 assert.equal(validateEpcQr(fixed),null);
 assert.deepEqual(fixed.split('\r\n'),['BCD','001','1','SCT','MANSDE66XXX','Evangelische Kirche Mannheim','DE44670505050039003007','','','','Spende für Petrus Wohnzimmer 541507-2872-33079']);
 assert.equal(screen.split('\r\n')[10],fixed.split('\r\n')[10]);
});
test('only exact whitespace placeholders are proposed; nonempty payment data never modified',()=>{
 const amount=screen.replace('\r\n \r\n ','\r\nEUR25.00\r\n ');
 assert.deepEqual(proposeEpcOptionalWhitespaceCorrections(amount).map(x=>x.line),[9,10]);
 assert.equal(approvedEpcPayload(amount,true).split('\r\n')[7],'EUR25.00');
});
test('broken IBAN check digit fails validation',()=>{
 const invalid=approvedEpcPayload(screen,true).replace('DE44','DE45');
 assert.match(validateEpcQr(invalid),/IBAN/);
});
test('service trailing space and optional blank placeholders are both proposed independently',()=>{
 const raw=screen.replace('SCT\r\n','SCT \r\n');
 assert.deepEqual(proposeEpcCorrections(raw).map(x=>x.line),[4,8,9,10]);
 assert.equal(validateEpcQr(approvedEpcPayload(raw,true)),null);
});

test('automatic QR-only technical formatting requires no employee checkbox and preserves source',()=>{
 const original=screen;
 const qr=formatEpcForQr(screen);
 assert.equal(validateEpcQr(qr),null);
 assert.deepEqual(qr.split('\r\n').slice(4,7),screen.split('\r\n').slice(4,7));
 assert.equal(qr.split('\r\n')[10],screen.split('\r\n')[10]);
 assert.equal(screen,original);
 assert.notEqual(qr,original);
});
test('ambiguous payment content remains invalid and never gets silently repaired',()=>{
 const broken=screen.replace('DE44','DE45');
 assert.equal(formatEpcForQr(broken),broken);
 assert.match(validateEpcQr(formatEpcForQr(broken)),/IBAN/);
 const dirty=screen.replace('Evangelische Kirche Mannheim',' Evangelische Kirche Mannheim');
 assert.equal(formatEpcForQr(dirty),dirty);
 assert.match(validateEpcQr(formatEpcForQr(dirty)),/Empfänger/);
 const wrongPurpose=screen.replace('Spende für Petrus Wohnzimmer 541507-2872-33079','X'.repeat(141));
 assert.equal(formatEpcForQr(wrongPurpose),wrongPurpose);
});
