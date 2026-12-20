import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const script = readFileSync(new URL('../public/AdressManager_InDesign.jsx', import.meta.url), 'utf8');
test('InDesign helper is legacy JSX compatible and checks source before merging', () => {
  assert.doesNotThrow(() => new Function('app', 'File', 'alert', 'confirm', script));
  assert.match(script, /selectDataSource\(source\)/);
  assert.match(script, /mergeRecords\(\)/);
  assert.match(script, /AM_Datensatz_ID/);
  assert.match(script, /cells\.length !== fields\.length/);
  assert.match(script, /seen\['id:' \+ cells\[0\]\]/);
});
test('InDesign helper does not silently overwrite documents', () => {
  assert.doesNotMatch(script, /\.save\s*\(/);
  assert.doesNotMatch(script, /template\.close\s*\(/);
  assert.match(script, /template\.modified/);
  assert.match(script, /confirm\(/);
});
