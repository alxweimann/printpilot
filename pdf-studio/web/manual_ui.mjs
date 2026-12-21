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
 const undo=[],redo=[];
 const snapshot=()=>structuredClone({slots,guides,selected});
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
  to.push(snapshot());({slots,guides,selected}=from.pop());
  $('manualGridStatus').textContent='';historyButtons();change();
 }
 $('manualUndo').onclick=()=>restore(undo,redo);
 $('manualRedo').onclick=()=>restore(redo,undo);
 $('manualGrid').onclick=()=>{
  const status=$('manualGridStatus'),s=slots[selected];
  if(!s||busy||drag)return;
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
  let invalid=0;slots.forEach((s,i)=>{const a=rectFor(s,back);if(!a){invalid++;return;}const [x,y,tw,th]=a;const p=back?s.back_page:s.page;let conflict=x-bleed<num('imposeL')-.001||y-bleed<num('imposeB')-.001||x+tw+bleed>w-num('imposeR')+.001||y+th+bleed>h-num('imposeT')+.001;
   for(let j=0;j<slots.length;j++){if(j===i)continue;const b=rectFor(slots[j],back);if(!b)continue;const [xx,yy,ww,hh]=b;if(Math.max(xx-x-tw,x-xx-ww)<2*bleed+num('imposeGapX')-.001&&Math.max(yy-y-th,y-yy-hh)<2*bleed+num('imposeGapY')-.001)conflict=true;}
   if(back&&p!=null){let d=sourceSize(p);if(!d)conflict=true;else{const r=(($('imposeTurn').value==='left_right'?-s.rotation:180-s.rotation)+(s.back_rotation||0)+360)%360;if(r%180===90)d=d.slice().reverse();if(Math.abs(d[0]-tw)>.001||Math.abs(d[1]-th)>.001)conflict=true;}}
   if(conflict)invalid++;
   box(x-bleed,y-bleed,tw+2*bleed,th+2*bleed,conflict?'#edb6b9':i===selected?'#99c9e6':'#cbdce8','#8e8d92');box(x,y,tw,th,p==null?'#eeeeee':null,i===selected?'#0868b0':'#3e5265');
   if(tw*scale>22&&th*scale>17){const cx=ox+(x+tw/2)*scale,cy=oy+(h-y-th/2)*scale;ctx.fillStyle='#203348';ctx.font='12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(''+(i+1)+' · '+(p??'–'),cx,cy);const rot=back?(($('imposeTurn').value==='left_right'?-s.rotation:180-s.rotation)+(s.back_rotation||0)+360)%360:s.rotation;ctx.save();ctx.translate(cx,cy);ctx.rotate(rot*Math.PI/180);ctx.strokeStyle='#203348';ctx.beginPath();ctx.moveTo(-3,-8);ctx.lineTo(0,-12);ctx.lineTo(3,-8);ctx.stroke();ctx.restore();}
  });
  for(const g of guides){let [x,y,r,t]=g.line_mm.map(Number);if(back){if($('imposeTurn').value==='left_right'){x=w-x;r=w-r;}else{y=h-y;t=h-t;}x+=num('imposeOffsetX');r+=num('imposeOffsetX');y+=num('imposeOffsetY');t+=num('imposeOffsetY');}ctx.strokeStyle=g.kind==='fold'?'#a16a1d':'#48545e';ctx.setLineDash(g.print?[]:[4,3]);ctx.beginPath();ctx.moveTo(ox+x*scale,oy+(h-y)*scale);ctx.lineTo(ox+r*scale,oy+(h-t)*scale);ctx.stroke();ctx.setLineDash([]);}
  $('manualHint').textContent=invalid?invalid+' Nutzen mit möglichem Geometriefehler. Serverprüfung erforderlich.':slots.length+' Nutzen · '+(back?'Widerdruck (gespiegelt)':'Schöndruck · Nutzen verschieben');
 }
 function selectedFields(){const s=slots[selected];$('manualDuplicate').disabled=busy||!s||slots.length>=250;$('manualRemove').disabled=busy||!s;$('manualSelected').hidden=!s;if(!s)return;$('manualSlotLabel').textContent='Nutzen '+(selected+1);$('manualPage').value=s.page??'';$('manualBack').value=s.back_page??'';$('manualX').value=s.xy_mm[0];$('manualY').value=s.xy_mm[1];$('manualRot').value=String(s.rotation);$('manualBackRot').value=String(s.back_rotation||0);$('manualGrain').value=s.grain||'any';}
 function renderGuides(){const h=$('manualGuideList');h.replaceChildren();guides.forEach((g,i)=>{const row=document.createElement('div');row.className='gang-title';const label=document.createElement('span');label.textContent=(g.kind==='fold'?'Falz':'Schnitt')+' '+g.line_mm.join(' / ')+' mm'+(g.print?' · Druckmarke':' · Vorschau');const b=document.createElement('button');b.type='button';b.textContent='Entfernen';b.disabled=busy;b.onclick=()=>{record();guides.splice(i,1);change();};row.append(label,b);h.append(row);});}
 function change(){$('manualGridStatus').textContent='';selectedFields();renderGuides();draw();onChange();}
 function refresh(isBusy){busy=isBusy;historyButtons();if(!duplex()&&face==='back'){face='front';$('manualFace').value='front';}$('manualFace').options[1].disabled=!duplex();$('manualBackFields').hidden=!duplex();for(const id of ['manualCols','manualRows','manualGrid','manualAdd','manualDuplicate','manualRemove','manualPage','manualBack','manualX','manualY','manualRot','manualBackRot','manualGrain','manualFace','manualGuideAdd','manualSave','manualLoad','manualPrintCount','manualGuideKind','manualGuideX','manualGuideY','manualGuideR','manualGuideT','manualGuidePrint'])$(id).disabled=busy;$('manualDuplicate').disabled=busy||selected<0||slots.length>=250;$('manualRemove').disabled=busy||selected<0;$('manualAdd').disabled=busy||slots.length>=250||!currentPDF().report;$('manualGuideAdd').disabled=busy||guides.length>=100;renderGuides();draw();}
 $('manualAdd').onclick=()=>{const p=currentPDF().page||1;record();slots.push({page:p,back_page:null,rotation:0,back_rotation:0,grain:'any',xy_mm:[round(num('imposeL')+num('imposeBleed')),round(num('imposeB')+num('imposeBleed'))]});selected=slots.length-1;change();};
 $('manualDuplicate').onclick=()=>{if(selected<0||slots.length>=250)return;record();const s=structuredClone(slots[selected]);s.xy_mm=s.xy_mm.map(v=>round(Number(v)+5));slots.push(s);selected=slots.length-1;change();};
 $('manualRemove').onclick=()=>{if(selected<0)return;record();slots.splice(selected,1);selected=Math.min(selected,slots.length-1);change();};
 $('manualFace').onchange=()=>{face=$('manualFace').value;draw();};
 const fields={manualPage:['page',v=>v===''?null:Number(v)],manualBack:['back_page',v=>v===''?null:Number(v)],manualRot:['rotation',Number],manualBackRot:['back_rotation',Number],manualGrain:['grain',String]};
 for(const [id,[key,parse]] of Object.entries(fields))$(id).onchange=()=>{if(selected>=0){record();slots[selected][key]=parse($(id).value);change();}};
 for(const [i,id] of ['manualX','manualY'].entries())$(id).onchange=()=>{if(selected>=0){record();slots[selected].xy_mm[i]=Number($(id).value);change();}};
 function point(e){const r=canvas.getBoundingClientRect(),v=view();if(!v||!r.width||!r.height)return null;return [(e.clientX-r.left)*canvas.width/r.width/v.scale-v.ox/v.scale,v.h-((e.clientY-r.top)*canvas.height/r.height-v.oy)/v.scale];}
 canvas.addEventListener('pointerdown',e=>{if(busy||drag)return;const p=point(e);if(!p)return;const back=face==='back'&&duplex();selected=-1;for(let i=slots.length-1;i>=0;i--){const a=rectFor(slots[i],back);if(a&&p[0]>=a[0]&&p[0]<=a[0]+a[2]&&p[1]>=a[1]&&p[1]<=a[1]+a[3]){selected=i;break;}}selectedFields();draw();if(selected>=0&&!back){drag={id:e.pointerId,x:p[0]-Number(slots[selected].xy_mm[0]),y:p[1]-Number(slots[selected].xy_mm[1])};canvas.setPointerCapture(e.pointerId);e.preventDefault();}});
 canvas.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId||busy)return;const p=point(e);if(!p)return;if(!drag.saved){record();drag.saved=true;}slots[selected].xy_mm=[round(Math.max(0,Math.min(2000,p[0]-drag.x))),round(Math.max(0,Math.min(2000,p[1]-drag.y)))];selectedFields();draw();onChange();});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,()=>{drag=null;});
 $('manualGuideAdd').onclick=()=>{const ids=['manualGuideX','manualGuideY','manualGuideR','manualGuideT'];if(ids.some(id=>!$(id).checkValidity()))return;record();guides.push({kind:$('manualGuideKind').value,line_mm:ids.map(num),print:$('manualGuidePrint').checked});change();};
 function options(){if(!$('manualPrintCount').checkValidity())throw Error('Ungültige Druckbogenauflage.');if(!slots.length)throw Error('Mindestens einen Nutzen hinzufügen.');const n=currentPDF().report?.page_count||0;if(slots.some(s=>[s.page,...(duplex()?[s.back_page]:[])].some(p=>p!==null&&(!Number.isInteger(p)||p<1||p>n))))throw Error('Ungültige Quellseitenzuordnung.');return {slots:slots.map(s=>duplex()?structuredClone(s):{page:s.page,xy_mm:s.xy_mm,rotation:s.rotation,grain:s.grain}),guides:structuredClone(guides),print_count:num('manualPrintCount'),duplex:duplex()};}
 $('manualSave').onclick=()=>{const settings=Object.fromEntries(fixedIds.map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value]));const blob=new Blob([JSON.stringify({version:1,kind:'printpilot-manual-template',settings,slots,guides},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='PrintPilot-Ausschiessvorlage.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 $('manualLoad').onchange=async()=>{const file=$('manualLoad').files[0];if(!file)return;try{if(file.size>250000)throw Error('Vorlage zu groß.');const v=JSON.parse(await file.text());if(v.version!==1||v.kind!=='printpilot-manual-template'||!v.settings||!Array.isArray(v.slots)||v.slots.length>250||!Array.isArray(v.guides)||v.guides.length>100)throw Error('Ungültige PrintPilot-Vorlage.');
  const validPage=p=>p===null||Number.isInteger(p)&&p>0;const rotation=r=>[0,90,180,270].includes(r);const coords=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=2000);
  if(v.slots.some(s=>!s||!validPage(s.page)||!validPage(s.back_page)||!coords(s.xy_mm,2)||!rotation(s.rotation)||!rotation(s.back_rotation)||!['any','width','height'].includes(s.grain))||v.guides.some(g=>!g||!coords(g.line_mm,4)||!['fold','crop'].includes(g.kind)||typeof g.print!=='boolean'))throw Error('Ungültige Vorlagengeometrie.');
  for(const id of fixedIds){const el=$(id),val=v.settings[id];if(el.type==='checkbox'){if(typeof val!=='boolean')throw Error('Ungültige Vorlageneinstellung.');}else if(typeof val!=='string'||(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===val))||id==='imposeDuplex'&&val==='shared')throw Error('Ungültige Vorlageneinstellung.');}
  // Validate settings on detached copies before mutating live controls.
  for(const id of fixedIds){const copy=$(id).cloneNode(true);if(copy.type!=='checkbox'){copy.value=v.settings[id];if(!copy.checkValidity())throw Error('Ungültige Vorlageneinstellung: '+id);}}
  for(const id of fixedIds){const el=$(id);if(el.type==='checkbox')el.checked=v.settings[id];else el.value=v.settings[id];}
  undo.length=redo.length=0;historyButtons();$('imposePreset').value='custom';slots=v.slots.map(s=>({page:s.page,back_page:s.back_page,xy_mm:s.xy_mm,rotation:s.rotation,back_rotation:s.back_rotation,grain:s.grain}));guides=v.guides.map(g=>({kind:g.kind,line_mm:g.line_mm,print:g.print}));selected=slots.length?0:-1;change();$('manualTemplateStatus').textContent='Vorlage geladen. PDF-Seiten und Maße prüfen.';
 }catch(e){$('manualTemplateStatus').textContent=e.message;}finally{$('manualLoad').value='';}};
 $('manualPrintCount').onchange=onChange;
 return {refresh,options};
}
