import {Versions,sampleCMYK,inkChip} from './object_state.mjs';
import {reviewCopy,currentPDF,selectFile,openSelection} from './app.js';
const ui = name => document.getElementById('obj'+name);
const fmt = n => n.toLocaleString('de-DE',{maximumFractionDigits:3});
const percent = values => values.map(v=>fmt(v*100)).join(' / ')+' %';
const label = r => r.side==='image'?'Bild · '+r.id:'#'+[...r.path,r.index].join('.')+' '+(r.text?'Text ':'')+(r.side==='fill'?'Fläche':'Kontur')+' · '+(r.color.startsWith('spot:')?r.color.slice(5):r.color.toUpperCase());
const describe = r => label(r)+' · Deckkraft '+fmt(100*r.alpha)+' % · '+percent(r.values)+' · '+(r.overprint?'Überdrucken':'Aussparen')+(r.width==null?'':' · '+fmt(r.width)+' pt');
const versions=new Versions();
const preview=document.getElementById('preview');
let afterURL, layers=[], rows=[], draft, revision=0, url;
const inks = Array.from('CMYK',letter=>{
  const field=document.createElement('label'), input=document.createElement('input');
  Object.assign(input,{type:'number',min:0,max:100,step:'any',required:true,value:letter==='K'?100:0});
  field.append(letter,input);
  ui('Ink').querySelector('.dimensions').append(field);
  return input;
});
const direct=id=>document.getElementById('direct'+id);
const hint=message=>direct('Hint').textContent=message;
const marker=document.createElement('span');
marker.id='pickPoint';
marker.hidden=true;
marker.setAttribute('aria-hidden','true');
preview.parentNode.append(marker);
const presets=[
  ['Cyan',[100,0,0,0]],['Magenta',[0,100,0,0]],['Gelb',[0,0,100,0]],
  ['Schwarz',[0,0,0,100]],['Papierweiß',[0,0,0,0]]
];
function fillInks(values){
  inks.forEach((field,i)=>field.value=values?Number(values[i].toFixed(5)):'');
}
for(const [name,values] of presets){
  const button=document.createElement('button');
  button.title=name;
  button.setAttribute('aria-label',name);
  button.style.backgroundColor=inkChip(values);
  button.onclick=()=>{fillInks(values);refresh()};
  document.getElementById('inkPresets').append(button);
}
function chips(mark){
  const replacing=ui('Action').value==='replace';
  ui('Swatches').hidden=!mark||!replacing;
  direct('Sample').disabled=!mark||mark.side==='image';
  if(!mark||!replacing)return;
  const source=sampleCMYK(mark);
  ui('Original').style.backgroundColor=source?inkChip(source):'transparent';
  ui('Original').textContent=source?'':'?';
  ui('TargetChip').style.backgroundColor=inkChip(inks.map(field=>field.valueAsNumber))||'transparent';
  ui('ColorNote').textContent=(source?'':'Sonderfarbe · CMYK-Vollton selbst festlegen. ')+
    'Farbfelder nur zur Orientierung, ohne ICC-Simulation.';
}
function markAt(x,y){
  marker.style.left=x*100+'%';
  marker.style.top=y*100+'%';
  marker.hidden=false;
}
document.addEventListener('studio-tool',({detail})=>{
  if(detail!=='objects'||!ui('Panel').open){
    marker.hidden=true;
    closeCompare();
    ui('Tool').value='';
    cursor();
  }
  hint(!detail?'Objekt für Farbe, Größe oder Entfernen anklicken.':'Werkzeug wählen und im Motiv klicken.');
});

function resetPlan(){
  closeCompare();
  ui('Compare').disabled=ui('Commit').disabled=true;
  draft=null;
  ui('Approve').checked=false;
  ui('Apply').disabled=ui('Approve').disabled=true;
  ui('Summary').textContent='';
}
function clearImage(){
  if(url) URL.revokeObjectURL(url);
  ui('Large').hidden=true;
  ui('Peak').textContent='';
}
const spotStroke=r=>!!r&&!r.text&&r.side==='stroke'&&r.color.startsWith('spot:');
const selected=()=>rows.find(r=>r.id===ui('Mark').value);
const currentEngine=()=>document.documentElement.dataset.geometry!=='no';
function setSize(mark){
  const mm=mark?.geometry?.mm;
  ui('PercentX').value=ui('PercentY').value=100;
  ui('Lock').checked=true;
  ui('SizeW').value=mm?Number(mm[0].toFixed(4)):'';
  ui('SizeH').value=mm?Number(mm[1].toFixed(4)):'';
  ui('SizeW').disabled=!mm?.[0];
  ui('SizeH').disabled=!mm?.[1];
}
function sizeInput(id){
  const mm=selected()?.geometry?.mm;
  if(!mm)return;
  const axis=['SizeW','PercentX'].includes(id)?0:1;
  const field=ui(id);
  const factor=id.startsWith('Size')?field.valueAsNumber/mm[axis]*100:field.valueAsNumber;
  for(const i of [0,1]){
    if(axis!==i&&!ui('Lock').checked)continue;
    const percent=ui(i?'PercentY':'PercentX'),size=ui(i?'SizeH':'SizeW');
    if(percent!==field)percent.value=Number.isFinite(factor)?Number(factor.toFixed(7)):'';
    if(size!==field)size.value=Number.isFinite(factor)?Number((factor*mm[i]/100).toFixed(4)):'';
  }
}
function geometryControls(r,action){
  const available=currentEngine()&&r&&!r.text;
  const image=r?.side==='image';
  for(const option of ui('Action').options){
    option.disabled=option.value==='scale'?!available||!r.geometry:
      option.value==='remove'?!available:option.value==='cut'?!available||!spotStroke(r):!!image&&!['white','hair','safe'].includes(option.value);
  }
  ui('Size').hidden=action!=='scale';
  ui('Scope').disabled=['layer','scale','remove'].includes(action);
  if(['scale','remove'].includes(action))ui('Scope').value='one';
  ui('ShapeHint').hidden=false;
  ui('ShapeHint').textContent=!currentEngine()?'Für Größe und Löschen bitte PDF-Dienst 7.6 starten.':
    r?.text?'Text kann farblich geändert werden. Größe und Löschen sind für Text gesperrt.':
    r?.geometry?'Pfad- oder Bildmaß ohne Strichstärke · '+r.geometry.mm.map(fmt).join(' × ')+' mm':'';
  if(action==='scale')ui('Rule').textContent='Um den Mittelpunkt entlang der Objektachsen skalieren. Die Kontur skaliert mit. Seitenrahmen und vorhandene Masken bleiben bestehen.';
  if(action==='remove')ui('Rule').textContent=image?'Nur diese Platzierung entfernen. Keine sichere Schwärzung.':'Gesamten Pfad einschließlich Füllung, Kontur und aller Teilpfade entfernen.';
  if(action==='cut')ui('Rule').textContent=spotStroke(r)?
    'Nur Striche der Sonderfarbe „'+r.color.slice(5)+'“ entfernen. Gleichfarbige Gestaltungslinien im Bereich sind ebenfalls betroffen. Füllungen bleiben erhalten.':'Bitte eine Sonderfarbkontur aus der Liste auswählen.';
  if(ui('Action').selectedOptions[0]?.disabled)ui('Plan').disabled=true;
}
direct('Cut').onclick=()=>{
  if(!currentEngine()){hint('Bitte den lokalen PDF-Dienst 7.6 starten.');return}
  if(ui('Controls').disabled||!openSelection())return;
  ui('List').open=true;
  ui('Plates').open=false;
  ui('Filter').value='cut';
  ui('Mark').selectedIndex=-1;
  ui('Scope').value='one';
  resetPlan();
  run({mode:'objects',options:{}},({plan})=>{
    inventory(plan);
    ui('Mark').selectedIndex=-1;
    ui('Action').value='cut';
    refresh();
    const message=ui('Mark').options.length?'Stanzlinie anhand der Sonderfarbe auswählen.':'Keine unterstützte Sonderfarbkontur auf dieser Seite gefunden.';
    ui('Status').textContent=message;
    hint(message);
    ui('Mark').scrollIntoView({block:'center'});
  });
};

function refresh(){
  resetPlan();
  const r=rows.find(x=>x.id===ui('Mark').value);
  chips(r);
  ui('Info').textContent=r?describe(r):'Kein Objekt ausgewählt';
  const action=ui('Action').value, auto=['hair','safe','white'].includes(action);
  ui('Scope').options[0].disabled=auto;
  if(auto && ui('Scope').value==='one') ui('Scope').value='page';
  ui('AlphaLabel').hidden=action!=='opacity';
  ui('Layers').hidden=action!=='layer';
  ui('Scope').disabled=action==='layer';
  ui('TargetLabel').hidden=action!=='merge';
  if(action==='merge'){
    const previous=ui('Target').value;
    const names=new Set(rows.filter(x=>x.page===r?.page&&x.color.startsWith('spot:')&&x.color!==r.color).map(x=>x.color));
    ui('Target').replaceChildren(...Array.from(names,n=>new Option(n.slice(5),n)));
    if(names.has(previous)) ui('Target').value=previous;
  }
  ui('Ink').hidden=action!=='replace';
  ui('Rule').textContent=auto?'Profil für alle unterstützten Objekte im Bereich.':'Seite und Dokument erfassen gleiche Farbwerte in Flächen und Konturen, bei Sonderfarben alle Tonwerte desselben Namens.';
  if(action==='layer') ui('Rule').textContent=layers.length?'':'Zuerst Objekte prüfen. Keine unterstützten Ebenen geladen.';
  ui('Plan').disabled=action==='layer'?!ui('Layer').value:(!auto&&!r)||(action==='merge'&&(!r?.color.startsWith('spot:')||!ui('Target').value));
  geometryControls(r,action);
  ui('Live').disabled=ui('Plan').disabled;
}
function list(){
  marker.hidden=true;
  const filter=ui('Filter').value, n=currentPDF().page, old=ui('Mark').value;
  const items=rows.filter(r=>r.page===n && ({all:true,cut:spotStroke(r),hair:r.width!=null&&r.width<Number(ui('Width').value),spot:r.color.startsWith('spot:'),op:r.overprint})[filter]);
  ui('Mark').replaceChildren(...items.map(r=>new Option(label(r),r.id)));
  ui('Mark').selectedIndex=items.findIndex(r=>r.id===old);
  if(!selected())setSize(null);
  refresh();
}
function reset(){
  revision++;
  rows=[];
  layers=[];
  ui('Layer').replaceChildren();
  ui('Sample').textContent='';
  hint('Objekt für Farbe, Größe oder Entfernen anklicken.');
  ui('Undo').disabled=!versions.can(-1);
  ui('Redo').disabled=!versions.can(1);
  ui('Save').disabled=!versions.current;
  const {file,report,page}=currentPDF();
  ui('Controls').disabled=!file||!report;
  ui('Page').textContent='Seite '+page;
  ui('Status').textContent=report?'':'Zuerst PDF öffnen.';
  ui('Inventory').textContent='';
  ui('Channel').replaceChildren(new Option('Farbauftrag','tac'));
  clearImage();
  list();
}
document.addEventListener('pdf-report-changed',reset);
ui('Controls').addEventListener('input',e=>{
  if(e.target===ui('Mark')){
    marker.hidden=true;
    const mark=rows.find(r=>r.id===ui('Mark').value);
    if(mark)fillInks(sampleCMYK(mark));
    setSize(mark);
    ui('Action').value=mark?.side==='image'?'scale':ui('Filter').value==='cut'?'cut':'replace';
    ui('Scope').value='one';
  }
  for(const key of ['PercentX','PercentY','SizeW','SizeH'])if(e.target===ui(key))sizeInput(key);
  if(e.target===ui('Lock')&&ui('Lock').checked)sizeInput('PercentX');
  if(e.target===ui('Action')&&['scale','remove','cut'].includes(e.target.value))ui('Scope').value='one';
  if([ui('Split'),ui('Tool')].includes(e.target)) return;
  if(e.target===ui('Approve')) {ui('Commit').disabled=ui('Apply').disabled=!draft||!e.target.checked;return;}
  if([ui('Limit'),ui('Channel')].includes(e.target)) return clearImage();
  if([ui('Width'),ui('Filter')].includes(e.target)) list();
  else refresh();
});
async function run(payload,done,stage='plan'){
  const {file,report}=currentPDF(), rev=revision;
  ui('Controls').disabled=true;
  ui('Status').textContent='Wird verarbeitet …';
  try{
    const query=new URLSearchParams({request:JSON.stringify({...payload,source:report.source_sha256})});
    const response=await fetch('/api/pdf-color-'+stage+'?'+query,{method:'POST',headers:{'Content-Type':'application/pdf'},body:file});
    if(!response.ok) throw Error((await response.json()).error);
    const data=await (stage==='plan'?response.json():response.blob());
    if(rev===revision){ui('Status').textContent='';await done(data);}
  }catch(e){if(rev===revision){ui('Status').textContent=e.message;hint(e.message);}}
  finally{if(rev===revision) ui('Controls').disabled=false;}
}
ui('Render').onclick=()=>{
  const channel=ui('Channel').value;
  clearImage();
  run({mode:'plates',page:currentPDF().page,channel,limit:Number(ui('Limit').value)},data=>{
    ui('Channel').replaceChildren(new Option('Farbauftrag','tac'),...data.channels.map(c=>new Option(c,c)));
    ui('Channel').value=channel;
    const bytes=Uint8Array.from(atob(data.png),c=>c.charCodeAt(0));
    url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
    ui('Image').src=ui('Large').href=url;
    ui('Large').hidden=false;
    ui('Peak').textContent=data.peak==null?channel:'Maximum '+fmt(data.peak)+' %';
  });
};
ui('Scan').onclick=()=>run({mode:'objects',options:{}},({plan})=>inventory(plan));
function inventory(plan){
  layers=plan.layers;
  ui('Layer').replaceChildren(...layers.map(l=>{
    const option=new Option(l.name+' · '+(l.visible?'ein':'aus')+(l.locked?' · gesperrt':''),l.id);
    option.disabled=l.locked;
    return option;
  }));
  ui('Layer').value=layers.find(l=>!l.locked)?.id||'';
  rows=plan.objects;
  const spots=[...new Set(rows.filter(r=>r.color.startsWith('spot:')).map(r=>r.color.slice(5)))];
  ui('Inventory').textContent=[rows.length+' Flächen und Konturen im Dokument','Sonderfarben in der Auswahl · '+(spots.join(', ')||'keine'),
    ...Object.entries(plan.skipped).map(([n,s])=>'S. '+n+' ausgelassen · '+Object.entries(s).map(([key,v])=>v+' × '+key).join(', '))].join('\n');
  list();
}
ui('Plan').onclick=planChange;
async function planChange(){
  resetPlan();
  const options={action:ui('Action').value,scope:ui('Scope').value,id:ui('Mark').value,minimum:Number(ui('Width').value),page:currentPDF().page};
  if(options.action==='cut')options.target=selected()?.color;
  if(options.action==='scale'){
    if(!['PercentX','PercentY'].every(id=>ui(id).reportValidity()))return;
    options.target=[ui('PercentX').valueAsNumber,ui('PercentY').valueAsNumber];
  }
  if(options.action==='layer'){
    options.id=ui('Layer').value;
    options.target=ui('Visible').value==='on';
  }
  if(options.action==='opacity'){
    if(!ui('Alpha').reportValidity()) return;
    options.target=Number(ui('Alpha').value);
  }
  if(options.action==='merge') options.target=ui('Target').value;
  if(options.action==='replace'){
    if(inks.some(i=>!i.reportValidity())) return;
    options.target=inks.map(i=>Number(i.value));
  }
  const payload={mode:'objects',options,metadata_policy:ui('Copy').checked?'working_copy':'preserve'};
  await run(payload,({plan,token})=>{
    const index=new Map(plan.objects.map(r=>[r.id,r]));
    const lines=plan.actions.map(a=>{
      if('visible' in a) return layers.find(l=>l.id===a.id).name+' → '+(a.visible?'einblenden':'ausblenden');
      const r=index.get(a.id);
      if(a.matrix)return 'S. '+r.page+' · '+label(r)+' → '+a.mm.map(fmt).join(' × ')+' mm';
      if(a.remove_stroke)return 'S. '+r.page+' · '+label(r)+' → nur Kontur entfernen';
      if(a.remove)return 'S. '+r.page+' · '+label(r)+' → ganzes Objekt entfernen';
      const change=[a.alpha!=null&&'Deckkraft '+fmt(a.alpha*100)+' %',a.spot?.slice(5),a.cmyk&&percent(a.cmyk),a.width&&fmt(a.width*r.scale)+' pt',a.overprint!=null&&(a.overprint?'Überdrucken':'Aussparen')].filter(Boolean).join(', ');
      return 'S. '+r.page+' '+describe(r)+' → '+change;
    });
    const m=plan.metadata_changes;
    ui('Summary').textContent=[lines.length===1?'1 Änderung':lines.length+' Änderungen',m.remove_xmp?'XMP wird entfernt':'',...m.remove_info_keys.map(k=>k+' wird entfernt'),...Object.keys(plan.skipped).map(n=>'S. '+n+' teilweise ausgelassen · '+Object.keys(plan.skipped[n]).join(', ')),...lines].filter(Boolean).join('\n');
    if(lines.length){draft={...payload,token};ui('Compare').disabled=ui('Approve').disabled=false;}
  });
};
ui('Live').onclick=async()=>{
  const rev=revision;
  await planChange();
  if(rev!==revision||!ui('Panel').open)return;
  if(draft)ui('Compare').click();
  else if(ui('Status').textContent)hint(ui('Status').textContent);
};
ui('Apply').onclick=()=>{
  if(!draft||!ui('Approve').checked) return;
  run({...draft,approve:true},blob=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download='PrintPilot-Objektkorrektur.zip';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    resetPlan();
    return reviewCopy(currentPDF().file,blob,'Objekte bearbeitet');
  },'apply');
};
reset();

function closeCompare(){
  ui('After')?.remove();
  ui('Divider')?.remove();
  if(afterURL) URL.revokeObjectURL(afterURL);
  afterURL=null;
  ui('ComparePanel').hidden=true;
}
function split(){
  const pos=ui('Split').value+'%';
  ui('After').style.clipPath='inset(0 0 0 '+pos+')';
  ui('Divider').style.left=pos;
}
ui('Close').onclick=()=>{closeCompare();hint('Vergleich geschlossen.')};
ui('Split').oninput=split;
ui('Compare').onclick=()=>{
  if(!draft) return;
  run(draft,blob=>{
    closeCompare();
    const after=new Image(), divider=document.createElement('div');
    after.id='objAfter';
    divider.id='objDivider';
    afterURL=URL.createObjectURL(blob);
    after.src=afterURL;
    preview.parentNode.append(after,divider);
    if(!ui('Panel').open){closeCompare();return;}
    ui('Split').value=marker.hidden?50:Math.round(parseFloat(marker.style.left));
    marker.hidden=true;
    ui('ComparePanel').hidden=false;
    ui('ComparePanel').scrollIntoView({block:'center'});
    hint('Links Original · rechts Änderung. Regler zum Vergleichen verschieben.');
    split();
  },'preview');
};
function cursor(){
  const mode=ui('Panel').open?ui('Tool').value:'';
  const report=document.getElementById('dock').hidden;
  preview.style.cursor=mode||report?'crosshair':'';
  direct('Select').setAttribute('aria-pressed',String(mode==='select'));
  direct('Sample').setAttribute('aria-pressed',String(mode==='sample'));
  if(!ui('Panel').open){marker.hidden=true;closeCompare();}
  if(mode)hint(mode==='sample'?'Zielfarbe im Motiv anklicken.':'Fläche, Kontur, Bild oder Schrift anklicken.');
}
ui('Panel').addEventListener('toggle',cursor);
ui('Tool').onchange=cursor;
preview.addEventListener('click',event=>{
  const rect=preview.getBoundingClientRect();
  const x=(event.clientX-rect.left)/rect.width,y=(event.clientY-rect.top)/rect.height;
  if(document.getElementById('dock').hidden&&!openSelection())return;
  const mode=ui('Tool').value;
  if(!mode||!ui('Panel').open||ui('Controls').disabled) return;
  if(mode==='sample'&&!ui('Mark').value){hint('Bitte zuerst das Objekt auswählen, dessen Farbe geändert werden soll.');return;}
  if(afterURL){hint('Zuerst Vergleich schließen.');ui('Status').textContent='Zuerst Vergleich schließen.';return;}
  if(mode==='select'){
    ui('Sample').textContent='';
    resetPlan();
    marker.hidden=true;
    ui('Mark').selectedIndex=-1;
    refresh();
  }
  hint('Objekt wird ermittelt …');
  run({mode:'pick',page:currentPDF().page,x,y},({hit,plan})=>{
    if(!ui('Panel').open)return;
    const mark=plan.objects.find(r=>r.id===hit);
    if(!mark){
      if(mode==='select'){
        inventory(plan);
        ui('Mark').selectedIndex=-1;
        refresh();
        ui('List').open=true;
      }
      hint('Kein eindeutiger Treffer. Deckendes Objekt oder Liste verwenden.');
      ui('Status').textContent=direct('Hint').textContent;
      return;
    }
    if(mode==='select'){
      ui('Filter').value='all';
      inventory(plan);
      ui('Mark').value=hit;
      ui('Scope').value='one';
      ui('Action').value=mark.side==='image'?'scale':'replace';
      setSize(mark);
      ui('List').open=ui('Plates').open=false;
      fillInks(sampleCMYK(mark));
      markAt(x,y);
      hint(label(mark)+' · '+percent(mark.values));
      ui('Info').scrollIntoView({block:'center'});
      refresh();
      ui('Status').textContent='Ausgewählt · '+describe(mark);
    }else{
      if(mark.side==='image'){hint('Pipette nur für einzelne Druckfarben verfügbar.');return;}
      hint('Pipette · '+label(mark));
      const values=sampleCMYK(mark);
      if(!values){
        const source=rows.find(r=>r.id===ui('Mark').value);
        if(!source?.color.startsWith('spot:')||source.color===mark.color){
          ui('Sample').textContent='Aufgenommen · '+describe(mark)+' · Zum Zusammenführen zuerst eine andere Sonderfarbe auswählen.';
          return;
        }
        ui('Action').value='merge';
        refresh();
        ui('Target').value=mark.color;
      }else{
        ui('Action').value='replace';
        inks.forEach((field,i)=>field.value=Number(values[i].toFixed(5)));
      }
      ui('Sample').textContent='Aufgenommen · '+describe(mark);
      refresh();
    }
  });
});
document.addEventListener('pdf-file-selected',({detail})=>{
  if(detail!==versions.current) versions.open(detail);
});
document.addEventListener('working-copy',({detail})=>versions.add(detail));
function openVersion(file){
  selectFile(file,currentPDF().page);
}
ui('Undo').onclick=()=>openVersion(versions.move(-1));
ui('Redo').onclick=()=>openVersion(versions.move(1));
ui('Commit').onclick=()=>{
  if(!draft||!ui('Approve').checked) return;
  const source=currentPDF().file;
  run({...draft,approve:true},blob=>reviewCopy(source,blob,'Objekte bearbeitet',{archive:false}),'copy');
};
ui('Save').onclick=()=>{
  const a=document.createElement('a');
  a.download='PrintPilot-Stand.pdf';
  a.href=URL.createObjectURL(versions.current);
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
};
