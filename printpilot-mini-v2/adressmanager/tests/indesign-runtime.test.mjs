import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const script = readFileSync(new URL('../public/AdressManager_InDesign.jsx', import.meta.url), 'utf8');
function simulate(data, { modified = false, confirmResult = true } = {}) {
  const events = { alerts: [], merged: 0, selected: 0, confirmations: 0, closed: 0 };
  const source = { name: 'Variablen.txt', fsName: '/local/Variablen.txt', exists: true, encoding: '',
    open: () => true, read: () => data, close: () => { events.closed++; } };
  const template = { name: 'Mailing.indd', modified,
    dataMergeProperties: {
      selectDataSource: file => { assert.equal(file, source); events.selected++; },
      mergeRecords: () => { events.merged++; }
    } };
  const File = { openDialog: () => source };
  runInNewContext(script, { app: { documents: [template], activeDocument: template }, File,
    alert: message => events.alerts.push(message), confirm: () => { events.confirmations++; return confirmResult; } });
  return events;
}
const good = '\uFEFFAM_Datensatz_ID\tName\tPLZ\r\nR000001\tAnna\t12345\r\nR000002\tBerta\t54321';
test('valid TSV merges once after explicit confirmation', () => {
  const e = simulate(good);
  assert.equal(e.merged, 1); assert.equal(e.selected, 1); assert.equal(e.confirmations, 1); assert.equal(e.closed, 1);
});
test('user cancellation prevents merge', () => {
  const e = simulate(good, { confirmResult: false });
  assert.equal(e.merged, 0); assert.equal(e.selected, 0);
});
test('unsaved InDesign template prevents merge', () => {
  const e = simulate(good, { modified: true });
  assert.equal(e.merged, 0); assert.equal(e.confirmations, 0);
});
test('duplicate IDs are blocked', () => {
  const e = simulate(good.replace('R000002', 'R000001'));
  assert.equal(e.merged, 0); assert.match(e.alerts.join(' '), /doppelte Datensatz-ID/);
});
test('duplicate column names are blocked', () => {
  const e = simulate(good.replace('Name\tPLZ', 'Name\tName'));
  assert.equal(e.merged, 0); assert.match(e.alerts.join(' '), /doppelter Spaltenname/);
});
test('malformed rows are blocked', () => {
  const e = simulate(good.replace('Berta\t54321', 'Berta'));
  assert.equal(e.merged, 0); assert.match(e.alerts.join(' '), /Feldanzahl/);
});
test('empty rows are blocked', () => {
  const e = simulate('AM_Datensatz_ID\tName\r\n');
  assert.equal(e.merged, 0);
});
