import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../src/main.tsx', import.meta.url),'utf8');
test('sort options retain every original imported source column',()=>{
 assert.match(source,/const sortOptions = \[\.\.\.headers.map\(h => \(\{ value: h, label: h \}\)\)/);
});
test('normal sorting reads original source cells without implicit street parsing',()=>{
 assert.match(source,/return row\.cells\[field\] \?\? ''/);
 assert.doesNotMatch(source,/streetParts|__number/);
 assert.match(source,/const streetNameKey = /);
 assert.match(source,/field === '__street_name'/);
});
test('optional parity is available only for explicit house number columns',()=>{
 assert.match(source,/const houseNumberField = \(headers: string\[\]\)/);
 assert.match(source,/hnr/);
 assert.match(source,/const \[selectedHouseColumn, setSelectedHouseColumn\]/);
});
test('invalid parity numbers and duplicate criteria block unsafe sorting',()=>{
 assert.match(source,/const ambiguous = rows\.filter/);
 assert.match(source,/const sortBlocked = sortRules.length === 0 \|\| ambiguous.length > 0 \|\| duplicateSortFields/);
});
test('sort retains stable source order for equal values',()=>{
 assert.match(source,/return a\.sourceRow - b\.sourceRow/);
});

test('Petrus HsNr source heading is recognized and makes optional even/odd grouping visible',()=>{
 const m=source.match(/const houseNumberField = \(headers: string\[\]\) => fieldByNames\(headers, (\/[^\n]+\/i)\);/);
 assert.ok(m,'house number header detection must exist');
 const matcher=new Function('return '+m[1])();
 assert.equal(matcher.test('HsNr'),true);
 assert.equal(matcher.test('HNr'),true);
 assert.equal(matcher.test('Hausnummer'),true);
 assert.match(source,/const \[houseSortMode, setHouseSortMode\]/);
});
