import test from 'node:test';
import assert from 'node:assert/strict';
import {createManualEditor} from './web/manual_ui.mjs';

function mock(){
 const elements=new Map(),drawing=new Proxy({}, {get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
 const values={imposeW:'250',imposeH:'200',imposeL:'5',imposeT:'5',imposeR:'5',imposeB:'5',imposeBleed:'3',imposeGapX:'2',imposeGapY:'2',imposeDuplex:'separate',imposeTurn:'left_right',imposeOffsetX:'0',imposeOffsetY:'0',imposeSheetGrain:'unknown',imposeMarkLength:'3',imposeMarkOffset:'0.5',imposeMarkColor:'black',manualPrintCount:'100',manualGuideKind:'fold',manualGuideX:'10',manualGuideY:'10',manualGuideR:'10',manualGuideT:'100'};
 const el=id=>{if(!elements.has(id)){const e={id,value:values[id]??'',type:['imposeCrop','imposeReg','manualGuidePrint'].includes(id)?'checkbox':'text',checked:false,options:[{value:'front'},{value:'back'}],width:640,height:460,children:[],events:{},getContext:()=>drawing,replaceChildren(){this.children=[];},append(...a){this.children.push(...a);},addEventListener(k,f){this.events[k]=f;},getBoundingClientRect:()=>({left:0,top:0,width:640,height:460}),setPointerCapture(){},checkValidity:()=>true,cloneNode(){return {...this}},click(){this.onclick?.()},files:[]};elements.set(id,e);}return elements.get(id)};
 globalThis.document={getElementById:el,createElement:()=>({append(){},click(){},children:[]})};
 let edits=0;
 const editor=createManualEditor({currentPDF:()=>({page:1,report:{page_count:2,pages:[{boxes:{TrimBox:{size_mm:['80','60']}}},{boxes:{TrimBox:{size_mm:['80','60']}}}]}}),onChange:()=>edits++});
 return {el,editor,edits:()=>edits};
}
test('manual draft add, page assignment, rotation, precision and duplicate',()=>{
 const {el,editor,edits}=mock();editor.refresh(false);el('manualAdd').click();
 el('manualX').value='12.34';el('manualX').onchange();el('manualBack').value='2';el('manualBack').onchange();el('manualRot').value='90';el('manualRot').onchange();
 assert.deepEqual(editor.options().slots[0],{page:1,back_page:2,rotation:90,back_rotation:0,grain:'any',xy_mm:[12.34,8]});
 el('manualDuplicate').click();assert.equal(editor.options().slots.length,2);assert.deepEqual(editor.options().slots[1].xy_mm,[17.34,13]);assert.ok(edits()>=5);
 el('manualRemove').click();assert.equal(editor.options().slots.length,1);
 el('manualGuideAdd').click();assert.equal(editor.options().guides.length,1);
});
test('pointer drag updates coordinates, back preview does not edit',()=>{
 const {el,editor}=mock();editor.refresh(false);el('manualAdd').click();
 const c=el('manualCanvas');const scale=Math.min(616/250,436/200),ox=(640-250*scale)/2,oy=(460-200*scale)/2;
 const event=(x,y)=>({clientX:ox+x*scale,clientY:oy+(200-y)*scale,pointerId:1,preventDefault(){}});
 c.events.pointerdown(event(18,18));c.events.pointermove(event(38,28));c.events.pointerup();
 assert.deepEqual(editor.options().slots[0].xy_mm,[28,18]);
 el('manualFace').value='back';el('manualFace').onchange();c.events.pointerdown(event(150,28));c.events.pointermove(event(170,38));c.events.pointerup();
 assert.deepEqual(editor.options().slots[0].xy_mm,[28,18]);
});
test('portable template round trip and invalid template rejection',async()=>{
 const {el,editor}=mock();editor.refresh(false);el('manualAdd').click();
 el('manualX').value='42.25';el('manualX').onchange();el('manualGuideAdd').click();
 let blob;const native=URL.createObjectURL;URL.createObjectURL=b=>{blob=b;return native(b);};
 try{el('manualSave').click();}finally{URL.createObjectURL=native;}
 const template=JSON.parse(await blob.text());assert.equal(template.kind,'printpilot-manual-template');assert.equal(template.slots[0].xy_mm[0],42.25);assert.equal(template.guides.length,1);
 el('manualRemove').click();el('manualLoad').files=[{size:blob.size,text:()=>blob.text()}];await el('manualLoad').onchange();assert.equal(editor.options().slots[0].xy_mm[0],42.25);
 template.slots[0].rotation=45;el('manualLoad').files=[{size:1000,text:async()=>JSON.stringify(template)}];await el('manualLoad').onchange();assert.equal(editor.options().slots[0].rotation,0);assert.match(el('manualTemplateStatus').textContent,/Ungültige/);
});
test('grid includes original and preserves rotated duplex assignment as one history step',()=>{
 const {el,editor}=mock();editor.refresh(false);el('manualAdd').click();
 el('manualBack').value='2';el('manualBack').onchange();el('manualRot').value='90';el('manualRot').onchange();
 el('manualCols').value='3';el('manualRows').value='2';el('manualGrid').click();
 const slots=editor.options().slots;assert.equal(slots.length,6);assert.deepEqual(slots[5].xy_mm,[144,96]);assert.equal(slots[5].back_page,2);
 el('manualUndo').click();assert.equal(editor.options().slots.length,1);el('manualRedo').click();assert.deepEqual(editor.options().slots,slots);
 el('manualGrid').click();assert.match(el('manualGridStatus').textContent,/kollidiert/);assert.equal(editor.options().slots.length,6);
 el('manualUndo').click();el('manualGuideAdd').click();assert.equal(el('manualRedo').disabled,true);el('manualUndo').click();assert.equal(editor.options().guides.length,0);
});
test('grid rejects oversize and back register overflow without partial changes',()=>{
 const {el,editor}=mock();editor.refresh(false);el('manualAdd').click();el('manualCols').value='2';el('manualRows').value='2';
 el('imposeOffsetY').value='-2';el('manualGrid').click();assert.match(el('manualGridStatus').textContent,/Widerdruck/);
 el('manualCols').value='3';el('manualGrid').click();assert.match(el('manualGridStatus').textContent,/Schöndruck/);
 el('manualCols').value='200';el('manualGrid').click();assert.match(el('manualGridStatus').textContent,/250/);assert.equal(editor.options().slots.length,1);
});
test('drag with multiple pointer events is one undo step',()=>{
 const {el,editor}=mock();editor.refresh(false);el('manualAdd').click();
 const c=el('manualCanvas'),ev=x=>({clientX:x,clientY:400,pointerId:1,preventDefault(){}});
 c.events.pointerdown(ev(100));c.events.pointermove(ev(130));c.events.pointermove(ev(150));c.events.pointerup();
 assert.notEqual(editor.options().slots[0].xy_mm[0],8);el('manualUndo').click();assert.deepEqual(editor.options().slots[0].xy_mm,[8,8]);
});
function set(el,id,value){el(id).value=String(value);el(id).onchange();}
function add(el,x,y,r=0){el('manualAdd').click();set(el,'manualX',x);set(el,'manualY',y);set(el,'manualRot',r);}
function arrange(el,action){el('manualAction').value=action;el('manualArrange').click();}
test('distribute rotated slots by equal free space and reject collisions',()=>{
 const {el,editor}=mock();editor.refresh(false);el('imposeW').value='350';
 add(el,10,12);add(el,105,24,90);add(el,250,10);el('manualAll').click();
 arrange(el,'spaceX');assert.deepEqual(editor.options().slots[1].xy_mm,[140,24]);
 arrange(el,'maxY');assert.deepEqual(editor.options().slots.map(s=>s.xy_mm[1]),[44,24,44]);
 const before=editor.options();arrange(el,'minX');assert.deepEqual(editor.options(),before);assert.match(el('manualMessage').textContent,/verworfen/);
 el('manualUndo').click();assert.equal(editor.options().slots[0].xy_mm[1],12);
});
test('groups translate as a unit and never enter the PDF API',()=>{
 const {el,editor}=mock();editor.refresh(false);
 add(el,10,10);add(el,100,10);el('manualAll').click();el('manualGroup').click();
 arrange(el,'sheet');assert.deepEqual(editor.options().slots.map(s=>s.xy_mm),[[40,70],[130,70]]);
 assert.equal('group' in editor.options().slots[0],false);el('manualUndo').click();assert.equal(editor.options().slots[0].xy_mm[0],10);
 el('manualUngroup').click();assert.equal(el('manualGroup').disabled,false);
 el('manualRemove').click();assert.throws(()=>editor.options());el('manualUndo').click();assert.equal(editor.options().slots.length,2);
});
test('snap to vertical guide, preserve relative multi-selection and zoom scale',()=>{
 const {el,editor}=mock();editor.refresh(false);add(el,10,10);add(el,100,10);
 el('manualGuideX').value=el('manualGuideR').value='34';el('manualGuideAdd').click();
 const c=el('manualCanvas');c.style={};set(el,'manualZoom',2);assert.equal(c.width,1280);
 const ev=(x,shiftKey=false)=>({clientX:47.5+2.24*x,clientY:395,pointerId:1,preventDefault(){},shiftKey});
 c.events.pointerdown(ev(20,true));assert.equal(el('manualCount').textContent,'2 ausgewählt');
 el('manualSnap').checked=true;c.events.pointerdown(ev(20));c.events.pointermove(ev(44.5));c.events.pointerup();
 assert.deepEqual(editor.options().slots.map(s=>s.xy_mm[0]),[34,124]);
});
import {trimPixels,registerBox} from './web/manual_ui.mjs';
test('asymmetric TrimBox on offset MediaBox follows PDF rotation',()=>{
 const boxes={MediaBox:{coordinates_pdf:[10,20,110,220]},TrimBox:{coordinates_pdf:[20,60,90,160]}};
 for(const [rotation,expected] of [[0,[10,60,70,100]],[90,[20,20,50,140]],[180,[20,40,70,100]],[270,[30,40,50,140]]]){
  assert.deepEqual(trimPixels({boxes,rotation},100,200).map(Math.round),expected);
 }
});
test('register through-view preserves physical register offset on each turn',()=>{
 assert.deepEqual(registerBox([153,18,80,60],[250,200],'left_right'),[17,18,80,60]);
 assert.deepEqual(registerBox([23,118,80,60],[250,200],'top_bottom'),[23,22,80,60]);
});
test('thumbnail drop creates slot and assigns reverse page with undo',()=>{
 const {el,editor}=mock();editor.refresh(false);const c=el('manualCanvas');
 const drop=n=>c.events.drop({clientX:320,clientY:230,preventDefault(){},dataTransfer:{getData:()=>String(n)}});
 drop(1);assert.deepEqual(editor.options().slots[0].xy_mm,[85,70]);
 set(el,'manualFace','back');drop(2);assert.equal(editor.options().slots[0].back_page,2);
 el('manualUndo').click();assert.equal(editor.options().slots[0].back_page,null);
});
test('drag from ruler creates a non-printing guide in millimetres',()=>{
 const {el,editor}=mock();el('manualRulers').checked=true;editor.refresh(false);add(el,10,10);
 const c=el('manualCanvas'),ev=x=>({pointerId:1,clientX:x,clientY:230,preventDefault(){}});
 c.events.pointerdown(ev(60));c.events.pointermove(ev(320));c.events.pointerup(ev(320));
 assert.deepEqual(editor.options().guides,[{kind:'fold',print:false,line_mm:[125,0,125,200]}]);
 el('manualUndo').click();assert.equal(editor.options().guides.length,0);
});
