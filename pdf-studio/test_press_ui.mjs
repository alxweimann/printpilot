import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSet,drawPress} from './web/press_ui.mjs';
const item={kind:'offset',xy_mm:[10,22],rotation:90,size_mm:4,scope:'content'};
const data={kind:'printpilot-press',version:1,items:[item]};
test('mark templates only return layout fields',()=>{
 assert.deepEqual(validateSet({...data,job:'job',items:[{...item,customer:'name'}]}),[item]);
});
test('mark templates reject malformed geometry',()=>{
 for(const bad of [{rotation:45},{xy_mm:[2]},{size_mm:NaN},{scope:'missing'},{kind:'unknown'}])assert.throws(()=>validateSet({...data,items:[{...item,...bad}]}));
});
test('color strip preview uses each CMYK patch',()=>{
 const colors=[];const ctx={save(){},restore(){},translate(){},rotate(){},fillRect(){colors.push(this.fillStyle)}};
 drawPress(ctx,{press_items:[{...item,patches:['1000','0100','0010','0001'],box_mm:[0,0,4,16]}]},(x,y)=>[x,y],1);
 assert.deepEqual(colors,['rgb(0,255,255)','rgb(255,0,255)','rgb(255,255,0)','rgb(0,0,0)']);
});
