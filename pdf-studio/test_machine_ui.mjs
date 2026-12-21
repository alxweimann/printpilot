import test from 'node:test';
import assert from 'node:assert/strict';
import {examples,profile,mergeLibrary,readLibrary,machineEditor} from './web/machine_ui.mjs';
test('four unverified presets and strict numeric limits',()=>{
 assert.equal(examples.length,4);
 for(const p of examples){assert.deepEqual(profile(p),p);assert.equal(p.checked,false);}
 for(const bad of [{OffsetX:21},{W:10,L:5,R:5},{T:500},{SheetGrain:'wrong'},{Bleed:1.101},{Crop:1},{GapY:null}]){
  assert.throws(()=>profile({...examples[0],settings:{...examples[0].settings,...bad}}));
 }
});
test('portable profiles omit order details and reject bad mark sets',()=>{
 const marks={kind:'printpilot-press',version:1,items:[{kind:'fold',scope:'all',xy_mm:[10,10],size_mm:4,rotation:90}],customer:'private'};
 const clean=profile({...examples[0],marks,job:'private',settings:{...examples[0].settings,order:'private'}});
 assert.ok(!JSON.stringify(clean).includes('private'));assert.equal(clean.marks.items[0].rotation,90);
 assert.throws(()=>profile({...clean,marks:{...marks,items:[]}}));
});
test('import renames conflicting names without overwriting existing entries or carrying verification',()=>{
 const old={...examples[0],checked:true};
 const all=mergeLibrary([old],[old]);assert.equal(all[0].checked,true);assert.equal(all[1].checked,false);
 assert.equal(all[1].name,old.name+' (2)');assert.equal(mergeLibrary(all,[old])[2].name,old.name+' (3)');
 assert.throws(()=>readLibrary({version:1,kind:'printpilot-machines',profiles:[old,old]}));
});
test('select, apply, edit, save and reload custom profile with duplex offsets and marks',()=>{
 const map=new Map(),storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
 globalThis.Option=class{constructor(text,value){this.text=text;this.value=value;}};
 const get=id=>{
  if(!map.has(id))map.set(id,{value:'',checked:false,querySelectorAll:()=>[],replaceChildren(){},append(){},checkValidity:()=>true});
  return map.get(id);
 };
 globalThis.document={getElementById:get};
 let marks=null,resets=0;
 const press={getSet:()=>marks,setSet:m=>{marks=m;}};
 let app=machineEditor(press,()=>resets++);
 get('machineSelect').value='e0';get('machineSelect').onchange();assert.equal(app.metadata(),null);
 get('machineApply').onclick();assert.equal(get('imposeW').value,'450');assert.equal(app.metadata().checked,false);
 get('imposeOffsetX').value='-1.25';get('imposeB').value='12';get('machineName').value='Druck 1';
 marks={kind:'printpilot-press',version:1,items:[{kind:'label',scope:'all',xy_mm:[15,13],size_mm:2,rotation:0}]};
 app.controls(false);assert.equal(app.metadata().modified,true);
 get('machineChecked').checked=true;get('machineSave').onclick();
 assert.deepEqual(app.metadata(),{name:'Druck 1',checked:true,modified:false});
 get('imposeB').value='7';app.controls(false);assert.equal(app.metadata().checked,false);
 app=machineEditor(press,()=>resets++);marks=null;get('machineSelect').value='u0';get('machineApply').onclick();
 assert.equal(get('imposeB').value,'12');assert.equal(get('imposeOffsetX').value,'-1.25');assert.equal(marks.items[0].kind,'label');
 assert.equal(resets,3);assert.equal(app.metadata().checked,true);
 get('imposeDuplex').value='shared';get('machineApply').onclick();assert.match(get('machineStatus').textContent,/getrennte Formen/);
 assert.throws(()=>app.metadata(),/Registerversatz/);
 get('machineDetach').onclick();assert.equal(app.metadata(),null);assert.equal(get('imposeB').value,'12');
});
