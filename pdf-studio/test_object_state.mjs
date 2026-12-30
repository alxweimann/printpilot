import test from 'node:test';
import assert from 'node:assert/strict';
import {Versions,sampleCMYK,inkChip} from './web/object_state.mjs';
test('undo, redo and branching',()=>{
  const h=new Versions(), [a,b,c]=[1,2,3].map(size=>({size}));
  h.open(a); h.add(b);
  assert.equal(h.move(-1),a);
  assert.equal(h.move(1),b);
  h.move(-1); h.add(c);
  assert.equal(h.can(1),false);
  assert.equal(h.move(-1),a);
  h.open(b);
  assert.equal(h.can(-1),false);
});
test('history limits',()=>{
  const h=new Versions();
  for(let i=0;i<30;i++) h.add({size:1});
  assert.equal(h.files.length,21);
  for(let i=0;i<4;i++) h.add({size:100*1024*1024});
  assert.equal(h.files.length,2);
});
test('eyedropper native colors, RGB approximation and spot handling',()=>{
  assert.deepEqual(sampleCMYK({color:'gray',values:[.25]}),[0,0,0,75]);
  assert.deepEqual(sampleCMYK({color:'rgb',values:[0,0,0]}),[0,0,0,100]);
  assert.deepEqual(sampleCMYK({color:'cmyk',values:[1,.5,.75,0]}),[100,50,75,0]);
  assert.equal(sampleCMYK({color:'spot:Blue',values:[1]}),null);
});
test('screen chips preserve source values and reject incomplete channels',()=>{
 const source=[100,0,0,0];
 assert.equal(inkChip(source),'rgb(0,255,255)');
 assert.deepEqual(source,[100,0,0,0]);
 assert.equal(inkChip([0,0,0,100]),'rgb(0,0,0)');
 assert.equal(inkChip([0,0,0,0]),'rgb(255,255,255)');
 assert.equal(inkChip([NaN,0,0,0]),'');
 assert.equal(inkChip([1,2,3]),'');
});
