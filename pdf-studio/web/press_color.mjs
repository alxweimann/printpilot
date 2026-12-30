import {reviewCopy,currentPDF} from './app.js';
const get=id=>document.getElementById(id), ui=id=>get('pc'+id);
const hints={
  neutral:'Gerätegrau, gleichkanaliges RGB und CMYK mit gleichen CMY-Werten und 100 % K werden auf K gesetzt.',
  mono:'Entfernt auch bunte Prozessfarben. Der Grauwert ist eine rechnerische Näherung. Sonderfarben bleiben erhalten.',
  limit:'Reduziert CMY proportional pro Objekt. Farbabweichungen sind möglich. Überlagerungen bleiben unberücksichtigt.',
  convert:'Das Quellprofil gilt für passende DeviceRGB-, DeviceGray- oder DeviceCMYK-Werte. Die Ausgabe verwendet DeviceCMYK ohne neue Profilzuweisung.',
  rename:'Ändert die ausgewählten Separation-Objekte. Alte Ressourcen können erhalten bleiben. Für vorhandene Zielplatten „Sonderfarbe zusammenführen“ verwenden.'
};
const storage='printpilot.press.v1';
let presets=[],draft=null,version=0,url;
const status=s=>ui('Status').textContent=s;
function hide(){
  if(url)URL.revokeObjectURL(url);
  url=null;ui('View').hidden=true;
}
function reset(){
  version++;draft=null;hide();status('');
  ui('Fields').disabled=false;
  ui('Report').textContent='';
  ui('Approve').checked=false;
  ui('Approve').disabled=ui('Preview').disabled=ui('Apply').disabled=true;
  const mode=ui('Mode').value;
  ui('Spot').hidden=mode!=='rename';ui('Max').hidden=mode!=='limit';
  ui('Hint').textContent=hints[mode];
}
function icc(){
  return {src:get('iccSource').value,dst:get('iccDestination').value,intent:get('iccIntent').value,
    bpc:get('iccBpc').checked,keep:get('iccBlack').checked};
}
function options(){
  const press={mode:ui('Mode').value,kind:ui('Kind').value};
  if(press.mode==='limit')press.limit=Number(ui('Limit').value);
  if(press.mode==='rename')Object.assign(press,{old:ui('Old').value.trim(),new:ui('New').value.trim()});
  if(press.mode==='convert'){
    Object.assign(press,icc());
    if(!press.src||!press.dst)throw Error('Bitte ICC-Quelle und CMYK-Ziel wählen.');
  }
  return {mode:'objects',options:{press,page:currentPDF().page},metadata_policy:ui('Working').checked?'working_copy':'preserve'};
}
function drawPresets(index=0){
  ui('Preset').replaceChildren(...presets.map((p,i)=>new Option(p.name,i)));
  ui('Preset').selectedIndex=presets.length?index:-1;
  ui('Delete').disabled=ui('Load').disabled=!presets.length;
}
function save(list,index){
  try{localStorage.setItem(storage,JSON.stringify(list));presets=list;drawPresets(index);status('Lokal gespeichert.');}
  catch{status('Browserspeicher nicht verfügbar.');}
}
ui('Save').onclick=()=>{
  const name=ui('Name').value.trim(),p={name,...icc()};
  if(!name||!p.src||!p.dst)return status('Name, ICC-Quelle und Ziel wählen.');
  const list=presets.slice();let i=list.findIndex(v=>v.name===name);
  if(i<0)i=list.length;
  else if(!confirm('Vorhandene Kombination überschreiben?'))return;
  list[i]=p;save(list,i);
};
ui('Delete').onclick=()=>{
  const i=ui('Preset').selectedIndex;
  if(i>=0&&confirm('Eigene Kombination löschen?'))save(presets.filter((_,k)=>k!==i),0);
};
ui('Load').onclick=()=>{
  const p=presets[ui('Preset').selectedIndex];
  if(!p)return;
  for(const [id,v] of [['iccSource',p.src],['iccDestination',p.dst],['iccIntent',p.intent]]){
    if(!Array.from(get(id).options).some(o=>o.value===v))return status('ICC-Bereich öffnen und fehlende Profile importieren.');
  }
  get('iccSource').value=p.src;get('iccDestination').value=p.dst;get('iccIntent').value=p.intent;
  get('iccBpc').checked=p.bpc;get('iccBlack').checked=p.keep;
  get('iccSource').dispatchEvent(new Event('change'));
  ui('Name').value=p.name;ui('Mode').value='convert';reset();status('Geladen · '+p.name);
};
function show(blob,caption){
  hide();url=URL.createObjectURL(blob);ui('View').href=ui('Image').src=url;
  ui('Caption').textContent=caption+' · Vergrößern';ui('View').hidden=false;
}
const fmt=values=>values.map(v=>(v*100).toLocaleString('de-DE',{maximumFractionDigits:2})).join('/')+' %';
async function run(stage,payload,done){
  const {file,report}=currentPDF(),rev=version;
  if(!file||!report)return status('Zuerst PDF öffnen.');
  ui('Fields').disabled=true;status('Wird verarbeitet …');
  try{
    const params=new URLSearchParams({request:JSON.stringify({...payload,source:report.source_sha256})});
    const response=await fetch('/api/pdf-color-'+stage+'?'+params,{method:'POST',body:file,headers:{'Content-Type':'application/pdf'}});
    if(!response.ok)throw Error((await response.json()).error);
    const data=await(stage==='plan'?response.json():response.blob());
    if(rev===version){status('');await done(data);}
  }catch(e){if(rev===version)status(e.message);}
  finally{if(rev===version)ui('Fields').disabled=false;}
}
ui('Plan').onclick=()=>{
  reset();
  let payload;
  try{payload=options();}catch(e){return status(e.message);}
  run('plan',payload,({plan,token})=>{
    const rows=new Map(plan.objects.map(r=>[r.id,r]));
    const lines=plan.actions.map(a=>{
      const r=rows.get(a.id);
      return 'S. '+r.page+' · '+(r.text?'Text':'Vektor')+' · '+r.color+' '+fmt(r.values)+' → '+(a.rename||fmt(a.cmyk));
    });
    const m=plan.metadata_changes;
    ui('Report').textContent=[lines.length+' Änderungen',plan.profiles?.join(' → '),m.remove_xmp&&'XMP entfällt',
      ...m.remove_info_keys.map(k=>k+' entfällt'),...Object.entries(plan.skipped).map(([n,s])=>'S. '+n+' ausgelassen · '+Object.keys(s).join(', ')),...lines].filter(Boolean).join('\n');
    if(lines.length){draft={...payload,token};ui('Preview').disabled=ui('Approve').disabled=false;}
  });
};
ui('Approve').onchange=()=>ui('Apply').disabled=!draft||!ui('Approve').checked;
ui('Preview').onclick=()=>draft&&run('preview',draft,b=>show(b,'Korrekturvorschau'));
ui('Apply').onclick=()=>{
  if(!draft||!ui('Approve').checked)return;
  run('apply',{...draft,approve:true},blob=>{
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='PrintPilot-Farbkorrektur.zip';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);reset();return reviewCopy(currentPDF().file,blob,'Druckfarben korrigiert');
  });
};
ui('Proof').onclick=()=>{
  hide();
  if(!icc().dst)return status('CMYK-Zielprofil im ICC-Bereich auswählen.');
  run('plan',{mode:'proof',page:currentPDF().page,dst_icc:icc().dst,paper:ui('Paper').checked},data=>{
    const blob=new Blob([Uint8Array.from(atob(data.png),c=>c.charCodeAt(0))],{type:'image/png'});
    show(blob,data.profile+(data.paper?' · Papierweiß':' · relativ'));
  });
};
for(const key of ['Mode','Kind','Old','New','Working','Limit'])ui(key).addEventListener('input',reset);
for(const key of ['Source','Destination','Intent','Bpc','Black','File'])get('icc'+key).addEventListener('change',reset);
ui('Paper').onchange=hide;
document.addEventListener('pdf-report-changed',reset);
try{const p=JSON.parse(localStorage.getItem(storage)||'[]');if(Array.isArray(p))presets=p.filter(x=>x?.name);}catch{}
drawPresets();reset();
