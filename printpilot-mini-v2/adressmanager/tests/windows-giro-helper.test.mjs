import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../src/windowsGiroFix.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
});
const exports = {};
vm.runInNewContext(compiled.outputText, { exports });
const { windowsGiroCmd, windowsGiroPowerShell, windowsGiroReadme } = exports;

test('Windows image helper runs locally next to the extracted merge file', () => {
  assert.match(windowsGiroCmd, /%~dp0GiroCode_Windows_Pfade\.ps1/);
  assert.match(windowsGiroCmd, /-NoProfile -ExecutionPolicy Bypass/);
  assert.match(windowsGiroPowerShell, /'Variablen\.txt'/);
  assert.match(windowsGiroPowerShell, /'Variablen_Windows\.txt'/);
  assert.match(windowsGiroPowerShell, /'@GiroCode'/);
  assert.match(windowsGiroPowerShell, /'QR\/'/);
  assert.match(windowsGiroReadme, /Originaldatei|Original/);
});
test('Windows helper fails closed on missing PNG, duplicate ID and wrong mapping', () => {
  assert.match(windowsGiroPowerShell, /Test-Path -LiteralPath \$absolute -PathType Leaf/);
  assert.match(windowsGiroPowerShell, /seen\.ContainsKey\(\$id\)/);
  assert.match(windowsGiroPowerShell, /-cne \$expected/);
  assert.match(windowsGiroPowerShell, /FileMode\]::CreateNew/);
  assert.match(windowsGiroPowerShell, /Unicode\.GetBytes\(\$result\)/);
  assert.doesNotMatch(windowsGiroPowerShell, /Remove-Item|Move-Item|Set-Content/);
});
test('ZIP includes optional helper only when GiroCode payload is present', () => {
  const app = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
  const start = app.indexOf('if (includePaymentPackage) {', app.indexOf('async function downloadProductionPackage'));
  const close = app.indexOf('// Number the verified sorted recipients', start);
  const segment = app.slice(start, close);
  assert.ok(start >= 0 && close > start);
  assert.match(segment, /GiroCode_Windows_Start\.cmd/);
  assert.match(segment, /GiroCode_Windows_Pfade\.ps1/);
  assert.match(segment, /GiroCode_Windows_Anleitung\.txt/);
});
