import {currentPDF} from './app.js';
const ui = name => document.getElementById('obj'+name);
const fmt = n => n.toLocaleString('de-DE',{maximumFractionDigits:3});
const percent = values => values.map(v=>fmt(v*100)).join(' / ')+' %';
const label = r => '#'+r.index+' '+(r.text?'Text ':'')+(r.side==='fill'?'Fläche':'Kontur')+' · '+(r.color.startsWith('spot:')?r.color.slice(5):r.color.toUpperCase());
const describe = r => label(r)+' · '+percent(r.values)+' · '+(r.overprint?'Überdrucken':'Aussparen')+(r.width==null?'':' · '+fmt(r.width)+' pt');
let rows=[], draft, revision=0, url;
const inks = Array.from('CMYK',letter=>{
  const field=document.createElement('label'), input=document.createElement('input');
  Object.assign(input,{type:'number',min:0,max:100,step:'any',required:true,value:letter==='K'?100:0});
  field.append(letter,input);
  ui('Ink').querySelector('.dimensions').append(field);
  return input;
});
function resetPlan(){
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
  ui('TargetLabel').hidden=action!=='merge';
  if(action==='merge'){
    const previous=ui('Target').value;
    const names=new Set(rows.filter(x=>x.page===r?.page&&x.color.startsWith('spot:')&&x.color!==r.color).map(x=>x.color));
    ui('Target').replaceChildren(...Array.from(names,n=>new Option(n.slice(5),n)));
    if(names.has(previous)) ui('Target').value=previous;
  }
  ui('Ink').hidden=action!=='replace';
  ui('Rule').textContent=auto?'Profil für alle unterstützten Objekte im Bereich.':'Seite und Dokument erfassen gleiche Farbwerte in Flächen und Konturen, bei Sonderfarben alle Tonwerte desselben Namens.';
  ui('Plan').disabled=(!auto&&!r)||(action==='merge'&&(!r?.color.startsWith('spot:')||!ui('Target').value));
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
  if(e.target===ui('Approve')) {ui('Apply').disabled=!draft||!e.target.checked;return;}
  if([ui('Limit'),ui('Channel')].includes(e.target)) return clearImage();
  if([ui('Width'),ui('Filter')].includes(e.target)) list();
  else refresh();
});
async function run(payload,done,apply=false){
  const {file,report}=currentPDF(), rev=revision;
  ui('Controls').disabled=true;
  ui('Status').textContent='Wird verarbeitet …';
  try{
    const query=new URLSearchParams({request:JSON.stringify({...payload,source:report.source_sha256})});
    const response=await fetch('/api/pdf-color-'+(apply?'apply':'plan')+'?'+query,{method:'POST',headers:{'Content-Type':'application/pdf'},body:file});
    if(!response.ok) throw Error((await response.json()).error);
    const data=await (apply?response.blob():response.json());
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
ui('Scan').onclick=()=>run({mode:'objects',options:{}},({plan})=>{
  rows=plan.objects;
  const spots=[...new Set(rows.filter(r=>r.color.startsWith('spot:')).map(r=>r.color.slice(5)))];
  ui('Inventory').textContent=[rows.length+' Flächen und Konturen im Dokument','Sonderfarben in der Auswahl · '+(spots.join(', ')||'keine'),
    ...Object.entries(plan.skipped).map(([n,s])=>'S. '+n+' ausgelassen · '+Object.entries(s).map(([key,v])=>v+' × '+key).join(', '))].join('\n');
  list();
});
ui('Plan').onclick=()=>{
  resetPlan();
  const options={action:ui('Action').value,scope:ui('Scope').value,id:ui('Mark').value,minimum:Number(ui('Width').value),page:currentPDF().page};
  if(options.action==='merge') options.target=ui('Target').value;
  if(options.action==='replace'){
    if(inks.some(i=>!i.reportValidity())) return;
    options.target=inks.map(i=>Number(i.value));
  }
  const payload={mode:'objects',options,metadata_policy:ui('Copy').checked?'working_copy':'preserve'};
  run(payload,({plan,token})=>{
    const index=new Map(plan.objects.map(r=>[r.id,r]));
    const lines=plan.actions.map(a=>{
      const r=index.get(a.id);
      const change=[a.spot?.slice(5),a.cmyk&&percent(a.cmyk),a.width&&fmt(a.width*r.scale)+' pt',a.overprint!=null&&(a.overprint?'Überdrucken':'Aussparen')].filter(Boolean).join(', ');
      return 'S. '+r.page+' '+describe(r)+' → '+change;
    });
    const m=plan.metadata_changes;
    ui('Summary').textContent=[lines.length+' Änderungen',m.remove_xmp?'XMP wird entfernt':'',...m.remove_info_keys.map(k=>k+' wird entfernt'),...Object.keys(plan.skipped).map(n=>'S. '+n+' teilweise ausgelassen · '+Object.keys(plan.skipped[n]).join(', ')),...lines].filter(Boolean).join('\n');
    if(lines.length){draft={...payload,token};ui('Approve').disabled=false;}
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
    ui('Status').textContent='Kopie erstellt. Die Vorschau zeigt weiterhin das Original.';
  },true);
};
reset();
