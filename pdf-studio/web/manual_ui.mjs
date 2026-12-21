/** Manual sheet draft. Only the server plan may authorize print export. */
const $=id=>document.getElementById(id);
const round=n=>Math.round(n*100)/100;
const fixedIds=['imposeW','imposeH','imposeL','imposeT','imposeR','imposeB','imposeBleed','imposeGapX','imposeGapY','imposeDuplex','imposeTurn','imposeOffsetX','imposeOffsetY','imposeSheetGrain','imposeCrop','imposeReg','imposeMarkLength','imposeMarkOffset','imposeMarkColor','manualPrintCount'];
export function createManualEditor({currentPDF,onChange}){
 let slots=[],guides=[],selected=-1,face='front',drag=null,busy=false;
 const canvas=$('manualCanvas'),ctx=canvas.getContext('2d');
 const num=id=>Number($(id).value);
 const duplex=()=>$('imposeDuplex').value==='separate';
 const sourceSize=p=>currentPDF().report?.pages?.[p-1]?.boxes?.TrimBox?.size_mm?.map(Number);
 let selection=new Set();
 const members=i=>slots[i]?.group?slots.flatMap((s,j)=>s.group===slots[i].group?[j]:[]):[i];
 function selectOnly(i){selected=i;selection=new Set(i<0?[]:members(i));}
 function units(){
  const groups=new Map();
  for(const i of selection){
   const key=slots[i].group??(-i-1);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(i);
  }
  return [...groups.values()];
 }
 function bounds(ids){
  const boxes=ids.map(i=>rectFor(slots[i]));
  if(!boxes.length||boxes.includes(null))return null;
  return [0,1].map(k=>[Math.min(...boxes.map(b=>b[k])),Math.max(...boxes.map(b=>b[k]+b[k+2]))]);
 }
 function move(ids,k,d){for(const i of ids)slots[i].xy_mm[k]=round(slots[i].xy_mm[k]+d);}
 function tools(){
  const n=selection.size,m=units().length;
  $('manualCount').textContent=n+' ausgewählt';
  $('manualAll').disabled=busy||!slots.length;
  $('manualGroup').disabled=busy||m<2;
  $('manualUngroup').disabled=busy||![...selection].some(i=>slots[i].group);
  $('manualArrange').disabled=busy||!n||face==='back';
  $('manualGrid').disabled=busy||n!==1;
  $('manualDuplicate').disabled=busy||!n||slots.length+n>250;
  $('manualRemove').disabled=busy||!n;
  $('manualRemove').textContent=n>1?'Auswahl entfernen':'Entfernen';
  $('manualSingle').hidden=n!==1;
 }
 $('manualAll').onclick=()=>{selection=new Set(slots.keys());selected=slots.length?0:-1;selectedFields();draw();};
 $('manualGroup').onclick=()=>{
  if(units().length<2)return;
  record();const id=1+Math.max(0,...slots.map(s=>s.group||0));
  for(const i of selection)slots[i].group=id;change();
 };
 $('manualUngroup').onclick=()=>{record();for(const i of selection)delete slots[i].group;change();};
 function validMove(){
  const bleed=num('imposeBleed'),eps=.00001;
  for(const back of duplex()?[false,true]:[false]){
   const boxes=slots.map(s=>rectFor(s,back));
   for(const i of selection){
    if(!boxes[i])return false;
    const [x,y,w,h]=boxes[i];
    if(x-bleed<num('imposeL')-eps||y-bleed<num('imposeB')-eps||x+w+bleed>num('imposeW')-num('imposeR')+eps||y+h+bleed>num('imposeH')-num('imposeT')+eps)return false;
    for(const [j,b] of boxes.entries()){
     if(!b||i===j)continue;
     const [a,c,u,v]=b;
     if(Math.max(a-x-w,x-a-u)<2*bleed+num('imposeGapX')-eps&&Math.max(c-y-h,y-c-v)<2*bleed+num('imposeGapY')-eps)return false;
    }
   }
  }
  return true;
 }
 $('manualArrange').onclick=()=>{
  const action=$('manualAction').value,k=action.endsWith('Y')?1:0,status=$('manualMessage');
  const items=units().map(ids=>({ids,box:bounds(ids)})),total=bounds([...selection]);
  if(!total||busy||face==='back')return;
  const before=slots;slots=structuredClone(slots);
  const reject=msg=>{slots=before;status.textContent=msg;};
  if(action.startsWith('sheet')){
   for(const axis of action==='sheet'?[0,1]:[k])move(selection,axis,(num(axis?'imposeH':'imposeW')-total[axis][0]-total[axis][1])/2);
  }else if(action.startsWith('space')){
   if(items.length<3)return reject('Zum Verteilen mindestens drei Nutzen oder Gruppen auswählen.');
   items.sort((a,b)=>a.box[k][0]-b.box[k][0]);
   const gap=(total[k][1]-total[k][0]-items.reduce((sum,it)=>sum+it.box[k][1]-it.box[k][0],0))/(items.length-1);
   if(gap+1e-5<2*num('imposeBleed')+num(k?'imposeGapY':'imposeGapX'))return reject('Für den gewünschten Mindestabstand fehlt Platz.');
   let pos=total[k][0];
   for(const {ids,box} of items){move(ids,k,pos-box[k][0]);pos+=box[k][1]-box[k][0]+gap;}
  }else{
   if(items.length<2)return reject('Zum Ausrichten mindestens zwei Nutzen oder Gruppen auswählen.');
   const anchor=pair=>action.startsWith('min')?pair[0]:action.startsWith('max')?pair[1]:(pair[0]+pair[1])/2;
   for(const {ids,box} of items)move(ids,k,anchor(total[k])-anchor(box[k]));
  }
  if(!validMove())return reject('Anordnung verworfen. Druckbereich, Beschnitt und Mindestabstände prüfen.');
  const result=slots;slots=before;record();slots=result;change();
 };
 function snap(k,delta){
  const box=drag.box[k],size=num(k?'imposeH':'imposeW'),bleed=num('imposeBleed');
  const radius=5*canvas.width/canvas.getBoundingClientRect().width/view().scale;
  let best=radius,adjust=0;
  function check(edge,target){const diff=target-edge-delta;if(Math.abs(diff)<best){best=Math.abs(diff);adjust=diff;}}
  check(box[0],num(k?'imposeB':'imposeL')+bleed);check(box[1],size-num(k?'imposeT':'imposeR')-bleed);
  check((box[0]+box[1])/2,size/2);
  for(const {line_mm:a} of guides)if(a[k]===a[k+2])for(const edge of box)check(edge,a[k]);
  const gap=2*bleed+num(k?'imposeGapY':'imposeGapX');
  slots.forEach((s,i)=>{
   if(selection.has(i))return;
   const b=rectFor(s);if(!b)return;
   check(box[0],b[k]);check(box[1],b[k]+b[k+2]);
   check(box[1],b[k]-gap);check(box[0],b[k]+b[k+2]+gap);
  });
  return delta+adjust;
 }
 $('manualZoom').onchange=()=>{
  const factor=num('manualZoom');canvas.width=640*factor;canvas.height=460*factor;
  canvas.style.width=100*factor+'%';draw();
 };
 $('manualExpand').onclick=()=>{
  const open=$('imposeManualFields').classList.toggle('expanded');
  $('manualExpand').textContent=open?'Verkleinern':'Vergrößern';draw();
 };
 const undo=[],redo=[];
 const snapshot=()=>structuredClone({slots,guides,selected,selection});
 function historyButtons(){
  $('manualUndo').disabled=busy||!undo.length;
  $('manualRedo').disabled=busy||!redo.length;
 }
 function record(){
  undo.push(snapshot());if(undo.length>50)undo.shift();
  redo.length=0;historyButtons();
 }
 function restore(from,to){
  if(busy||drag||!from.length)return;
  to.push(snapshot());({slots,guides,selected,selection}=from.pop());
  $('manualGridStatus').textContent='';historyButtons();change();
 }
 $('manualUndo').onclick=()=>restore(undo,redo);
 $('manualRedo').onclick=()=>restore(redo,undo);
 $('manualGrid').onclick=()=>{
  const status=$('manualGridStatus'),s=slots[selected];
  if(!s||busy||drag||selection.size!==1)return;
  const cols=num('manualCols'),rows=num('manualRows');
  if(![cols,rows].every(n=>Number.isInteger(n)&&n>=1)||cols*rows<2||slots.length+cols*rows-1>250){
   status.textContent='Mindestens zwei Rasterfelder und höchstens 250 Nutzen pro Bogen wählen.';return;
  }
  const rect=rectFor(s);
  if(!rect){status.textContent='Zuerst eine gültige Quellseite zuordnen.';return;}
  const [x,y,w,h]=rect,bleed=num('imposeBleed'),gx=num('imposeGapX'),gy=num('imposeGapY');
  const stepX=Math.ceil((w+2*bleed+gx-.000001)*100)/100;
  const stepY=Math.ceil((h+2*bleed+gy-.000001)*100)/100;
  const added=[];
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
   if(!i&&!j)continue;
   added.push({...s,xy_mm:[round(x+i*stepX),round(y+j*stepY)]});
  }
  const all=slots.concat(added);
  for(const back of duplex()?[false,true]:[false]){
   const boxes=all.map(slot=>rectFor(slot,back));
   for(let i=slots.length;i<boxes.length;i++){
    const [a,b,c,d]=boxes[i];
    if(a-bleed<num('imposeL')-.00001||b-bleed<num('imposeB')-.00001||a+c+bleed>num('imposeW')-num('imposeR')+.00001||b+d+bleed>num('imposeH')-num('imposeT')+.00001){
     status.textContent='Das Raster überschreitet den Druckbereich im '+(back?'Widerdruck.':'Schöndruck.');return;
    }
    for(const other of boxes.slice(0,i)){
     if(!other)continue;
     const [u,v,m,n]=other;
     if(Math.max(u-a-c,a-u-m)<2*bleed+gx-.00001&&Math.max(v-b-d,b-v-n)<2*bleed+gy-.00001){
      status.textContent='Ein neuer Nutzen kollidiert mit einem vorhandenen Nutzen oder unterschreitet den Abstand.';return;
     }
    }
   }
  }
  record();slots=all;change();
  status.textContent=cols+' × '+rows+' Nutzen angelegt. Rasterabstand '+stepX+' × '+stepY+' mm.';
 };
 function rectFor(s,back=false){
  const dim=sourceSize(s.page??s.back_page);if(!dim)return null;
  let [w,h]=dim;if(s.rotation%180===90)[w,h]=[h,w];let [x,y]=s.xy_mm.map(Number);
  if(back){if($('imposeTurn').value==='left_right')x=num('imposeW')-x-w;else y=num('imposeH')-y-h;x+=num('imposeOffsetX');y+=num('imposeOffsetY');}
  return [x,y,w,h];
 }
 function view(){const w=num('imposeW'),h=num('imposeH');if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return null;const scale=Math.min((canvas.width-24)/w,(canvas.height-24)/h);return {w,h,scale,ox:(canvas.width-w*scale)/2,oy:(canvas.height-h*scale)/2};}
 function draw(){
  const v=view();ctx.fillStyle='#242830';ctx.fillRect(0,0,canvas.width,canvas.height);if(!v)return;
  const {w,h,scale,ox,oy}=v,back=face==='back'&&duplex(),bleed=num('imposeBleed');
  const box=(x,y,a,b,fill,stroke)=>{const xx=ox+x*scale,yy=oy+(h-y-b)*scale;if(fill){ctx.fillStyle=fill;ctx.fillRect(xx,yy,a*scale,b*scale);}if(stroke){ctx.strokeStyle=stroke;ctx.strokeRect(xx,yy,a*scale,b*scale);}};
  box(0,0,w,h,'#f8f8f7','#888');ctx.setLineDash([5,4]);box(num('imposeL'),num('imposeB'),w-num('imposeL')-num('imposeR'),h-num('imposeB')-num('imposeT'),null,'#85858a');ctx.setLineDash([]);
  const boxes=slots.map(s=>rectFor(s,back)),clearX=2*bleed+num('imposeGapX')-.00001,clearY=2*bleed+num('imposeGapY')-.00001;
  let invalid=0;slots.forEach((s,i)=>{const a=boxes[i];if(!a){invalid++;return;}const [x,y,tw,th]=a;const p=back?s.back_page:s.page;let conflict=x-bleed<num('imposeL')-.001||y-bleed<num('imposeB')-.001||x+tw+bleed>w-num('imposeR')+.001||y+th+bleed>h-num('imposeT')+.001;
   for(let j=0;j<slots.length;j++){if(j===i)continue;const b=boxes[j];if(!b)continue;const [xx,yy,ww,hh]=b;if(Math.max(xx-x-tw,x-xx-ww)<clearX&&Math.max(yy-y-th,y-yy-hh)<clearY){conflict=true;break;}}
   if(back&&p!=null){let d=sourceSize(p);if(!d)conflict=true;else{const r=(($('imposeTurn').value==='left_right'?-s.rotation:180-s.rotation)+(s.back_rotation||0)+360)%360;if(r%180===90)d=d.slice().reverse();if(Math.abs(d[0]-tw)>.001||Math.abs(d[1]-th)>.001)conflict=true;}}
   if(conflict)invalid++;
   box(x-bleed,y-bleed,tw+2*bleed,th+2*bleed,conflict?'#edb6b9':selection.has(i)?'#99c9e6':'#cbdce8','#8e8d92');box(x,y,tw,th,p==null?'#eeeeee':null,selection.has(i)?'#0868b0':'#3e5265');
   if(tw*scale>22&&th*scale>17){const cx=ox+(x+tw/2)*scale,cy=oy+(h-y-th/2)*scale;ctx.fillStyle='#203348';ctx.font='12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(''+(i+1)+' · '+(p??'–'),cx,cy);const rot=back?(($('imposeTurn').value==='left_right'?-s.rotation:180-s.rotation)+(s.back_rotation||0)+360)%360:s.rotation;ctx.save();ctx.translate(cx,cy);ctx.rotate(rot*Math.PI/180);ctx.strokeStyle='#203348';ctx.beginPath();ctx.moveTo(-3,-8);ctx.lineTo(0,-12);ctx.lineTo(3,-8);ctx.stroke();ctx.restore();}
  });
  for(const g of guides){let [x,y,r,t]=g.line_mm.map(Number);if(back){if($('imposeTurn').value==='left_right'){x=w-x;r=w-r;}else{y=h-y;t=h-t;}x+=num('imposeOffsetX');r+=num('imposeOffsetX');y+=num('imposeOffsetY');t+=num('imposeOffsetY');}ctx.strokeStyle=g.kind==='fold'?'#a16a1d':'#48545e';ctx.setLineDash(g.print?[]:[4,3]);ctx.beginPath();ctx.moveTo(ox+x*scale,oy+(h-y)*scale);ctx.lineTo(ox+r*scale,oy+(h-t)*scale);ctx.stroke();ctx.setLineDash([]);}
  $('manualHint').textContent=invalid?invalid+' Nutzen mit möglichem Geometriefehler. Serverprüfung erforderlich.':slots.length+' Nutzen · '+(back?'Widerdruck (gespiegelt)':'Schöndruck · Nutzen verschieben');
 }
 function selectedFields(){const s=slots[selected];$('manualDuplicate').disabled=busy||!s||slots.length>=250;$('manualRemove').disabled=busy||!s;$('manualSelected').hidden=!s;tools();if(!s)return;$('manualSlotLabel').textContent=selection.size>1?selection.size+' Nutzen':'Nutzen '+(selected+1);$('manualPage').value=s.page??'';$('manualBack').value=s.back_page??'';$('manualX').value=s.xy_mm[0];$('manualY').value=s.xy_mm[1];$('manualRot').value=String(s.rotation);$('manualBackRot').value=String(s.back_rotation||0);$('manualGrain').value=s.grain||'any';}
 function renderGuides(){const h=$('manualGuideList');h.replaceChildren();guides.forEach((g,i)=>{const row=document.createElement('div');row.className='gang-title';const label=document.createElement('span');label.textContent=(g.kind==='fold'?'Falz':'Schnitt')+' '+g.line_mm.join(' / ')+' mm'+(g.print?' · Druckmarke':' · Vorschau');const b=document.createElement('button');b.type='button';b.textContent='Entfernen';b.disabled=busy;b.onclick=()=>{record();guides.splice(i,1);change();};row.append(label,b);h.append(row);});}
 function change(){$('manualMessage').textContent='';$('manualGridStatus').textContent='';selectedFields();renderGuides();draw();onChange();}
 function refresh(isBusy){busy=isBusy;historyButtons();if(!duplex()&&face==='back'){face='front';$('manualFace').value='front';}$('manualFace').options[1].disabled=!duplex();$('manualBackFields').hidden=!duplex();for(const id of ['manualCols','manualRows','manualGrid','manualAdd','manualDuplicate','manualRemove','manualPage','manualBack','manualX','manualY','manualRot','manualBackRot','manualGrain','manualFace','manualGuideAdd','manualSave','manualLoad','manualPrintCount','manualGuideKind','manualGuideX','manualGuideY','manualGuideR','manualGuideT','manualGuidePrint'])$(id).disabled=busy;$('manualDuplicate').disabled=busy||selected<0||slots.length>=250;$('manualRemove').disabled=busy||selected<0;$('manualAdd').disabled=busy||slots.length>=250||!currentPDF().report;$('manualGuideAdd').disabled=busy||guides.length>=100;tools();renderGuides();draw();}
 $('manualAdd').onclick=()=>{const p=currentPDF().page||1;record();slots.push({page:p,back_page:null,rotation:0,back_rotation:0,grain:'any',xy_mm:[round(num('imposeL')+num('imposeBleed')),round(num('imposeB')+num('imposeBleed'))]});selectOnly(slots.length-1);change();};
 $('manualDuplicate').onclick=()=>{
  if(!selection.size||slots.length+selection.size>250)return;
  record();let next=Math.max(0,...slots.map(s=>s.group||0));const groups=new Map(),copies=[];
  for(const i of selection){
   const s=structuredClone(slots[i]);s.xy_mm=s.xy_mm.map(v=>round(Number(v)+5));
   if(s.group){if(!groups.has(s.group))groups.set(s.group,++next);s.group=groups.get(s.group);}
   copies.push(slots.length);slots.push(s);
  }
  selection=new Set(copies);selected=copies[0];change();
 };
 $('manualRemove').onclick=()=>{if(!selection.size)return;record();slots=slots.filter((_,i)=>!selection.has(i));selectOnly(Math.min(selected,slots.length-1));change();};
 $('manualFace').onchange=()=>{face=$('manualFace').value;tools();draw();};
 const fields={manualPage:['page',v=>v===''?null:Number(v)],manualBack:['back_page',v=>v===''?null:Number(v)],manualRot:['rotation',Number],manualBackRot:['back_rotation',Number],manualGrain:['grain',String]};
 for(const [id,[key,parse]] of Object.entries(fields))$(id).onchange=()=>{if(selected>=0){record();slots[selected][key]=parse($(id).value);change();}};
 for(const [i,id] of ['manualX','manualY'].entries())$(id).onchange=()=>{if(selected>=0){record();slots[selected].xy_mm[i]=Number($(id).value);change();}};
 function point(e){const r=canvas.getBoundingClientRect(),v=view();if(!v||!r.width||!r.height)return null;return [(e.clientX-r.left)*canvas.width/r.width/v.scale-v.ox/v.scale,v.h-((e.clientY-r.top)*canvas.height/r.height-v.oy)/v.scale];}
 canvas.addEventListener('pointerdown',e=>{
  if(busy||drag)return;
  if($('manualPan').checked){drag={id:e.pointerId,pan:true,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);return;}
  const p=point(e);if(!p)return;
  const back=face==='back'&&duplex();let hit=-1;
  for(let i=slots.length-1;i>=0;i--){
   const a=rectFor(slots[i],back);
   if(a&&p[0]>=a[0]&&p[0]<=a[0]+a[2]&&p[1]>=a[1]&&p[1]<=a[1]+a[3]){hit=i;break;}
  }
  const toggle=e.shiftKey||$('manualMulti').checked;
  if(hit<0)selectOnly(-1);
  else if(toggle){
   const remove=selection.has(hit);
   for(const i of members(hit))remove?selection.delete(i):selection.add(i);
   selected=remove?([...selection][0]??-1):hit;
  }else if(!selection.has(hit))selectOnly(hit);
  selectedFields();draw();
  const box=bounds([...selection]);
  if(box&&!back&&!toggle){
   drag={id:e.pointerId,p,box,start:[...selection].map(i=>[i,...slots[i].xy_mm])};
   canvas.setPointerCapture(e.pointerId);e.preventDefault();
  }
 });
 canvas.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId||busy)return;
  if(drag.pan){$('manualViewport').scrollBy(drag.x-e.clientX,drag.y-e.clientY);drag.x=e.clientX;drag.y=e.clientY;return;}
  const p=point(e);if(!p)return;
  if(!drag.saved){record();drag.saved=true;onChange();}
  const d=p.map((v,k)=>{
   const delta=v-drag.p[k];
   return Math.max(-drag.box[k][0],Math.min(2000-drag.box[k][1],$('manualSnap').checked&&!e.altKey?snap(k,delta):delta));
  });
  for(const [i,x,y] of drag.start)slots[i].xy_mm=[round(x+d[0]),round(y+d[1])];
  selectedFields();draw();
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{if(!e||drag?.id===e.pointerId)drag=null;});
 $('manualGuideAdd').onclick=()=>{const ids=['manualGuideX','manualGuideY','manualGuideR','manualGuideT'];if(ids.some(id=>!$(id).checkValidity()))return;record();guides.push({kind:$('manualGuideKind').value,line_mm:ids.map(num),print:$('manualGuidePrint').checked});change();};
 function options(){if(!$('manualPrintCount').checkValidity())throw Error('Ungültige Druckbogenauflage.');if(!slots.length)throw Error('Mindestens einen Nutzen hinzufügen.');const n=currentPDF().report?.page_count||0;if(slots.some(s=>[s.page,...(duplex()?[s.back_page]:[])].some(p=>p!==null&&(!Number.isInteger(p)||p<1||p>n))))throw Error('Ungültige Quellseitenzuordnung.');return {slots:slots.map(({group,...s})=>duplex()?structuredClone(s):{page:s.page,xy_mm:s.xy_mm,rotation:s.rotation,grain:s.grain}),guides:structuredClone(guides),print_count:num('manualPrintCount'),duplex:duplex()};}
 $('manualSave').onclick=()=>{const settings=Object.fromEntries(fixedIds.map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value]));const blob=new Blob([JSON.stringify({version:1,kind:'printpilot-manual-template',settings,slots,guides},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='PrintPilot-Ausschiessvorlage.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 $('manualLoad').onchange=async()=>{const file=$('manualLoad').files[0];if(!file)return;try{if(file.size>250000)throw Error('Vorlage zu groß.');const v=JSON.parse(await file.text());if(v.version!==1||v.kind!=='printpilot-manual-template'||!v.settings||!Array.isArray(v.slots)||v.slots.length>250||!Array.isArray(v.guides)||v.guides.length>100)throw Error('Ungültige PrintPilot-Vorlage.');
  const validPage=p=>p===null||Number.isInteger(p)&&p>0;const rotation=r=>[0,90,180,270].includes(r);const coords=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=2000);
  if(v.slots.some(s=>!s||(s.group!==undefined&&(!Number.isInteger(s.group)||s.group<1||s.group>10000000))||!validPage(s.page)||!validPage(s.back_page)||!coords(s.xy_mm,2)||!rotation(s.rotation)||!rotation(s.back_rotation)||!['any','width','height'].includes(s.grain))||v.guides.some(g=>!g||!coords(g.line_mm,4)||!['fold','crop'].includes(g.kind)||typeof g.print!=='boolean'))throw Error('Ungültige Vorlagengeometrie.');
  for(const id of fixedIds){const el=$(id),val=v.settings[id];if(el.type==='checkbox'){if(typeof val!=='boolean')throw Error('Ungültige Vorlageneinstellung.');}else if(typeof val!=='string'||(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===val))||id==='imposeDuplex'&&val==='shared')throw Error('Ungültige Vorlageneinstellung.');}
  // Validate settings on detached copies before mutating live controls.
  for(const id of fixedIds){const copy=$(id).cloneNode(true);if(copy.type!=='checkbox'){copy.value=v.settings[id];if(!copy.checkValidity())throw Error('Ungültige Vorlageneinstellung: '+id);}}
  for(const id of fixedIds){const el=$(id);if(el.type==='checkbox')el.checked=v.settings[id];else el.value=v.settings[id];}
  undo.length=redo.length=0;historyButtons();$('imposePreset').value='custom';slots=v.slots.map(s=>({...s.group&&{group:s.group},page:s.page,back_page:s.back_page,xy_mm:s.xy_mm,rotation:s.rotation,back_rotation:s.back_rotation,grain:s.grain}));guides=v.guides.map(g=>({kind:g.kind,line_mm:g.line_mm,print:g.print}));selectOnly(slots.length?0:-1);change();$('manualTemplateStatus').textContent='Vorlage geladen. PDF-Seiten und Maße prüfen.';
 }catch(e){$('manualTemplateStatus').textContent=e.message;}finally{$('manualLoad').value='';}};
 $('manualPrintCount').onchange=onChange;
 return {refresh,options};
}
