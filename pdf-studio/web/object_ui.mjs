import {Versions,sampleCMYK} from './object_state.mjs';
import {currentPDF,selectFile} from './app.js';
const ui = name => document.getElementById('obj'+name);
const fmt = n => n.toLocaleString('de-DE',{maximumFractionDigits:3});
const percent = values => values.map(v=>fmt(v*100)).join(' / ')+' %';
const label = r => '#'+[...r.path,r.index].join('.')+' '+(r.text?'Text ':'')+(r.side==='fill'?'Fläche':'Kontur')+' · '+(r.color.startsWith('spot:')?r.color.slice(5):r.color.toUpperCase());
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
function refresh(){
  resetPlan();
  const r=rows.find(x=>x.id===ui('Mark').value);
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
}
function list(){
  const filter=ui('Filter').value, n=currentPDF().page, old=ui('Mark').value;
  const items=rows.filter(r=>r.page===n && ({all:true,hair:r.width!=null&&r.width<Number(ui('Width').value),spot:r.color.startsWith('spot:'),op:r.overprint})[filter]);
  ui('Mark').replaceChildren(...items.map(r=>new Option(label(r),r.id)));
  ui('Mark').selectedIndex=Math.max(0,items.findIndex(r=>r.id===old));
  refresh();
}
function reset(){
  revision++;
  rows=[];
  layers=[];
  ui('Layer').replaceChildren();
  ui('Sample').textContent='';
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
    if(rev===revision){ui('Status').textContent='';done(data);}
  }catch(e){if(rev===revision) ui('Status').textContent=e.message;}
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
ui('Plan').onclick=()=>{
  resetPlan();
  const options={action:ui('Action').value,scope:ui('Scope').value,id:ui('Mark').value,minimum:Number(ui('Width').value),page:currentPDF().page};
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
  run(payload,({plan,token})=>{
    const index=new Map(plan.objects.map(r=>[r.id,r]));
    const lines=plan.actions.map(a=>{
      if('visible' in a) return layers.find(l=>l.id===a.id).name+' → '+(a.visible?'einblenden':'ausblenden');
      const r=index.get(a.id);
      const change=[a.alpha!=null&&'Deckkraft '+fmt(a.alpha*100)+' %',a.spot?.slice(5),a.cmyk&&percent(a.cmyk),a.width&&fmt(a.width*r.scale)+' pt',a.overprint!=null&&(a.overprint?'Überdrucken':'Aussparen')].filter(Boolean).join(', ');
      return 'S. '+r.page+' '+describe(r)+' → '+change;
    });
    const m=plan.metadata_changes;
    ui('Summary').textContent=[lines.length+' Änderungen',m.remove_xmp?'XMP wird entfernt':'',...m.remove_info_keys.map(k=>k+' wird entfernt'),...Object.keys(plan.skipped).map(n=>'S. '+n+' teilweise ausgelassen · '+Object.keys(plan.skipped[n]).join(', ')),...lines].filter(Boolean).join('\n');
    if(lines.length){draft={...payload,token};ui('Compare').disabled=ui('Approve').disabled=false;}
  });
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
    ui('Status').textContent='Kopie erstellt. Der aktuelle Stand bleibt geöffnet.';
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
ui('Close').onclick=closeCompare;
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
    ui('ComparePanel').hidden=false;
    split();
  },'preview');
};
function cursor(){
  preview.style.cursor=ui('Panel').open&&ui('Tool').value?'crosshair':'';
}
ui('Panel').addEventListener('toggle',cursor);
ui('Tool').onchange=cursor;
preview.addEventListener('click',event=>{
  const mode=ui('Tool').value;
  if(!mode||!ui('Panel').open||ui('Controls').disabled) return;
  if(afterURL){ui('Status').textContent='Zuerst Vergleich schließen.';return;}
  const rect=preview.getBoundingClientRect();
  run({mode:'pick',page:currentPDF().page,x:(event.clientX-rect.left)/rect.width,y:(event.clientY-rect.top)/rect.height},({hit,plan})=>{
    const mark=plan.objects.find(r=>r.id===hit);
    if(!mark){ui('Status').textContent='Kein eindeutiger Treffer. Bitte Objektliste verwenden.';return;}
    if(mode==='select'){
      ui('Filter').value='all';
      inventory(plan);
      ui('Mark').value=hit;
      ui('Scope').value='one';
      if(['layer','hair','white','safe'].includes(ui('Action').value)) ui('Action').value='replace';
      refresh();
      ui('Status').textContent='Ausgewählt · '+describe(mark);
    }else{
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
function openVersion(file){
  selectFile(file,currentPDF().page);
}
ui('Undo').onclick=()=>openVersion(versions.move(-1));
ui('Redo').onclick=()=>openVersion(versions.move(1));
ui('Commit').onclick=()=>{
  if(!draft||!ui('Approve').checked) return;
  run({...draft,approve:true},blob=>{
    const file=new File([blob],'PrintPilot-Arbeitskopie.pdf',{type:'application/pdf'});
    versions.add(file);
    openVersion(file);
  },'copy');
};
ui('Save').onclick=()=>{
  const a=document.createElement('a');
  a.download='PrintPilot-Stand.pdf';
  a.href=URL.createObjectURL(versions.current);
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
};
