import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { webcrypto } from 'node:crypto';
const source = fs.readFileSync(new URL('../src/productionRun.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { fileManifest, createRunManifest } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
test('SHA-256 is deterministic and contains no source content', async () => {
  globalThis.crypto ||= webcrypto;
  const a = await fileManifest('Variablen.txt', new TextEncoder().encode('private record'));
  const b = await fileManifest('Variablen.txt', new TextEncoder().encode('private record'));
  assert.deepEqual(a, b);
  assert.equal(a.sha256.length, 64);
  assert.ok(!JSON.stringify(a).includes('private record'));
});
test('manifest records only hashes, counts and identifiers', async () => {
  globalThis.crypto ||= webcrypto;
  const file = await fileManifest('Variablen.txt', new TextEncoder().encode('example'));
  const run = createRunManifest({runId:'RUN-1',createdAt:'2026-10-31T00:00:00Z',projectId:'AM-1',recordCount:2,fieldCount:3,sourceSha256:file.sha256,files:[file]});
  assert.equal(run.status, 'BESTANDEN');
  assert.equal(run.files[0].name, 'Variablen.txt');
  assert.equal(run.checks.uniqueIds, true);
});
test('empty and duplicate production files fail closed', async () => {
  globalThis.crypto ||= webcrypto;
  await assert.rejects(() => fileManifest('Variablen.txt', new Uint8Array()));
  const f = await fileManifest('Variablen.txt', new Uint8Array([1]));
  assert.throws(() => createRunManifest({runId:'RUN-1',createdAt:'now',projectId:null,recordCount:1,fieldCount:2,sourceSha256:f.sha256,files:[f,f]}), /Doppelte/);
});
test('downloaded audit excludes source values and proposed changes', () => {
  const main = fs.readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
  const report = main.slice(main.indexOf('function downloadReport()'), main.indexOf('// Separate payment export'));
  assert.ok(!report.includes('original: issue.original'));
  assert.ok(!report.includes('suggestion: issue.suggestion'));
  assert.match(main, /downloadProductionPackage/);
  assert.match(main, /Produktionslauf.json/);
});

test('source checksum is recorded separately from ZIP files', async () => {
  globalThis.crypto ||= webcrypto;
  const file = await fileManifest('Variablen.txt', new Uint8Array([1,2,3]));
  const source = await fileManifest('Original', new Uint8Array([4,5,6]));
  const run = createRunManifest({runId:'RUN-2',createdAt:'2026-10-31T00:00:00Z',projectId:null,recordCount:1,fieldCount:2,sourceSha256:source.sha256,files:[file]});
  assert.equal(run.files.length, 1);
  assert.equal(run.sourceSha256, source.sha256);
  assert.notEqual(run.sourceSha256, run.files[0].sha256);
});
