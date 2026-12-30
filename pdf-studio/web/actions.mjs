import {reviewCopy,currentPDF,resultEntry} from './app.js';

const $=key=>document.getElementById('act'+key);
const edges=['mirror','stretch','background','marks','safety'];
const actions={neutral:'Neutrales RGB, Grau und Tiefschwarz → K',mono:'Auch bunte Texte und Vektoren → K',limit:'Farbauftrag begrenzen · CMY reduzieren',mirror:'Beschnitt spiegeln',stretch:'Beschnitt strecken',background:'Hintergrund verlängern',marks:'Schnittmarken entfernen',safety:'Sicherheitsabstand und Randmotiv prüfen',white:'Weiß aussparen',hair:'Haarlinien verstärken',black_text:'CMYK-Text mit 100 % K auf reines Schwarz setzen',replace:'Farbe durch CMYK ersetzen',opacity:'Deckkraft setzen',overprint:'Überdrucken',knockout:'Aussparen'};
const colors={all:'Alle Farben',gray:'Grau',rgb:'RGB',cmyk:'CMYK',spot:'Sonderfarbe'};
const kinds={all:'Text und Vektor',text:'Text',vector:'Vektor'};
const sides={all:'Fläche und Kontur',fill:'Fläche',stroke:'Kontur'};
const pages={all:'Alle Seiten',first:'Erste Seite',last:'Letzte Seite',odd:'Ungerade',even:'Gerade'};
const templates=[
  {name:'Iridesse – Druckdaten vorbereiten',process:'digital',settings:{image_ppi:250,bleed_mm:3},steps:[{action:'white'},{action:'hair',target:.25,kind:'vector',side:'stroke'}]},
  {name:'Offset – Druckdaten vorbereiten',process:'offset',settings:{image_ppi:300,bleed_mm:3},steps:[{action:'white'},{action:'hair',target:.3,kind:'vector',side:'stroke'}]}
];
const key='printpilot.actions.v1';
let saved=[], steps=[], selected=0, files=[], review=[], busy=false, fromCurrent=false;
const node=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
const status=message=>{$('Status').textContent=message;};
function download(blob,name){
  const a=node('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
function invalidate(){
  review=[];$('Review').replaceChildren();$('Approve').checked=false;
  $('Approve').disabled=$('Apply').disabled=true;
  status('');
}
function library(index=0){
  $('Library').replaceChildren(...[...templates,...saved].map((p,i)=>new Option((i<templates.length?'Vorlage · ':'Eigene · ')+p.name,i)));
  $('Library').value=index;
  $('Delete').disabled=index<templates.length;
}
function load(profile){
  invalidate();
  $('Name').value=profile.name;
  $('Process').value=profile.process;
  $('Ppi').value=profile.settings.image_ppi;
  $('Bleed').value=profile.settings.bleed_mm;
  $('Tac').value=profile.settings.tac_limit??'';
  steps=structuredClone(profile.steps);selected=0;
  render();
}
function profile(){
  for(const id of ['Name','Ppi','Bleed','Tac']) if(!$(id).reportValidity()) throw Error('Profilwerte prüfen.');
  const settings={image_ppi:Number($('Ppi').value),bleed_mm:Number($('Bleed').value)};
  if($('Tac').value!=='') settings.tac_limit=Number($('Tac').value);
  return {name:$('Name').value.trim(),process:$('Process').value,settings,steps:structuredClone(steps)};
}
async function validated(p){
  const response=await fetch('/api/actions-validate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)});
  if(!response.ok) throw Error((await response.json()).error);
  return p;
}
async function task(fn){
  if(busy) return;
  busy=true;$('Editor').disabled=true;
  try{await fn();}catch(e){status(e.message);}
  finally{busy=false;$('Editor').disabled=false;}
}
function persist(list,index){
  localStorage.setItem(key,JSON.stringify(list));saved=list;library(index);
}
$('Library').onchange=()=>{
  const i=Number($('Library').value);library(i);load([...templates,...saved][i]);
};
$('Save').onclick=()=>task(async()=>{
  const p=await validated(profile()),list=[...saved];
  let i=list.findIndex(v=>v.name===p.name);
  if(i<0) i=list.length;
  else if(!confirm('Eigene Liste „'+p.name+'“ überschreiben?')) return;
  list[i]=p;persist(list,i+templates.length);status('In diesem Browser gespeichert.');
});
$('Delete').onclick=()=>{
  const i=Number($('Library').value)-templates.length;
  if(i<0||!confirm('Eigene Liste „'+saved[i].name+'“ löschen?')) return;
  try{persist(saved.filter((_,n)=>n!==i),0);load(templates[0]);}catch(e){status(e.message);}
};
$('Export').onclick=()=>task(async()=>{
  const p=await validated(profile());
  download(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}),'PrintPilot-Aktionsliste.json');
});
$('Import').onchange=()=>task(async()=>{
  const f=$('Import').files[0];$('Import').value='';
  if(!f) return;
  if(f.size>65536) throw Error('Profil größer als 64 KiB.');
  const p=await validated(JSON.parse(await f.text()));
  library(-1);load(p);status('Importiert. Zum Behalten lokal speichern.');
});
function description(s){
  const target=Array.isArray(s.target)?s.target.join('/')+(edges.includes(s.action)?' mm L/O/R/U':' %'):s.target!=null?s.target+(s.action==='hair'?' pt':s.action==='safety'?' mm':' %'):'';
  return [actions[s.action],target,kinds[s.kind],sides[s.side],colors[s.color],s.spot,s.values?.join('/'),pages[s.pages],
    s.first||s.last?'S. '+(s.first||1)+'–'+(s.last||'Ende'):'',s.count&&s.count+' Seiten',s.size&&s.size.join(' × ')+' mm'].filter(Boolean).join(' · ');
}
function button(text,title,disabled,fn){
  const b=node('button',text);b.title=title;b.setAttribute('aria-label',title);b.disabled=disabled;b.onclick=fn;return b;
}
function order(){
  $('Order').replaceChildren();
  steps.forEach((s,i)=>{
    const row=node('div'), label=(i+1)+'. '+description(s);
    const select=button(label,label,false,()=>{selected=i;render();});
    select.setAttribute('aria-pressed',String(i===selected));
    function move(delta){
      steps.splice(i,1);steps.splice(i+delta,0,s);selected=i+delta;invalidate();render();
    }
    row.append(select,button('↑','Nach oben',i===0,()=>move(-1)),button('↓','Nach unten',i===steps.length-1,()=>move(1)),
      button('×','Entfernen',steps.length===1,()=>{steps.splice(i,1);selected=Math.min(i,steps.length-1);invalidate();render();}));
    $('Order').append(row);
  });
  $('Add').disabled=$('Clone').disabled=steps.length>=20;
}
function render(){
  order();
  const s=steps[selected], panel=$('Step');
  panel.replaceChildren(node('strong','Schritt '+(selected+1)));
  function field(key,title,options,placeholder='',list=false){
    const l=node('label',title),el=node(options?'select':'input');l.append(el);panel.append(l);
    if(options) for(const [v,t] of Object.entries(options)) el.add(new Option(t,v));
    else el.placeholder=placeholder;
    el.value=Array.isArray(s[key])?s[key].join(' / '):s[key]??(options?'all':'');
    el.oninput=()=>{
      const v=el.value.trim();
      if(!v||v==='all') delete s[key];
      else if(options||key==='spot') s[key]=v;
      else if(list) s[key]=v.split(/[\s/;×x]+/).map(x=>x?Number(x.replace(',','.')):NaN);
      else s[key]=Number(v.replace(',','.'));
      invalidate();
      if(key==='action'){
        delete s.target;
        if(edges.includes(v)){
          for(const k of ['color','spot','side','kind','values']) delete s[k];
          if(v==='safety') s.target=3;
          else if(v!=='marks') s.target=[3,3,3,3];
        }
        if(v==='limit') s.target=300;
        if(v==='hair') s.target=.25;
        if(v==='opacity') s.target=100;
        if(v==='replace') s.target=[0,0,0,100];
        render();
      }else if(key==='color'){
        delete s.values;delete s.spot;render();
      }else order();
    };
  }
  field('action','Aktion',actions);
  if(s.action==='safety') field('target','Sicherheitsabstand in mm');
  if(['mirror','stretch','background'].includes(s.action)) field('target','Beschnitt links / oben / rechts / unten in mm',null,'3 / 3 / 3 / 3',true);
  if(s.action==='replace'){
    field('target','Ziel CMYK in %',null,'0 / 0 / 0 / 100',true);
    panel.append(node('small','Ohne Farbfilter werden alle unterstützten Farben ersetzt. Sonderfarbtöne werden linear skaliert.'));
  }
  if(s.action==='mono') panel.append(node('small','Entfernt Farbe auch aus bunten Texten und Vektoren. Bilder und Sonderfarben bleiben erhalten.'));
  if(s.action==='limit'){
    field('target','Maximaler CMYK-Objektwert in %');
    panel.append(node('small','CMY wird proportional gekürzt. K bleibt gleich. Farbabweichungen möglich.'));
  }
  if(s.action==='hair') field('target','Mindestbreite in pt');
  if(s.action==='opacity') field('target','Deckkraft in %');
  panel.append(node('strong','Bedingungen · alle müssen zutreffen'));
  if(!edges.includes(s.action)){
  field('kind','Objektart',kinds);field('side','Bereich',sides);field('color','Farbe',colors);
  if(s.color==='spot') field('spot','Exakter Sonderfarbname',null,'Alle Sonderfarben');
  if(s.color&&s.color!=='all') field('values','Exakte Werte in %',null,'Alle Tonwerte',true);
  }
  field('pages','Seitenauswahl',pages);
  field('first','Ab Seite',null,'Erste');field('last','Bis Seite',null,'Letzte');
  field('count','Seitenzahl im Dokument',null,'Beliebig');
  field('size','TrimBox in mm · ±0,1 mm',null,'Breite × Höhe',true);
}
function insert(step){
  steps.splice(++selected,0,step);invalidate();render();
}
$('Add').onclick=()=>insert({action:'white'});
$('Clone').onclick=()=>insert(structuredClone(steps[selected]));
for(const id of ['Name','Process','Ppi','Bleed','Tac','Copy']) $(id).oninput=invalidate;
function choose(list,current=false){
  invalidate();files=list;fromCurrent=current;
  $('Names').textContent=files.map((f,i)=>(i+1)+'. '+f.name).join('\n');
  if(!files.length) status('Keine PDF ausgewählt.');
}
$('Current').onclick=()=>choose(currentPDF().file?[currentPDF().file]:[],true);
document.addEventListener('pdf-file-selected',()=>{if(fromCurrent&&!busy) choose([]);});
$('Files').onchange=()=>{choose([...$('Files').files]);$('Files').value='';};
async function send(apply){
  if(fromCurrent&&files[0]!==currentPDF().file) throw Error('Geöffnete PDF wurde gewechselt. Bitte neu auswählen.');
  if(!files.length||files.length>30||files.reduce((n,f)=>n+f.size,0)>104857600) throw Error('1 bis 30 PDFs mit insgesamt maximal 100 MiB auswählen.');
  const selectedFiles=files.map((file,i)=>({file,row:review[i]})).filter(x=>!apply||x.row?.box?.checked);
  if(apply&&(!$('Approve').checked||!selectedFiles.length)) throw Error('Auswahl bestätigen.');
  const config={profile:profile(),policy:$('Copy').checked?'working_copy':'preserve',approve:apply,
    files:selectedFiles.map(({file,row})=>({name:file.name,size:file.size,token:apply?row.token:null}))};
  const json=new TextEncoder().encode(JSON.stringify(config));
  const size=new ArrayBuffer(4);new DataView(size).setUint32(0,json.length);
  const response=await fetch('/api/actions-'+(apply?'apply':'plan'),{method:'POST',
    body:new Blob([size,json,...selectedFiles.map(x=>x.file)],{type:'application/x-printpilot-actions'})});
  if(!response.ok) throw Error((await response.json()).error);
  return response;
}
function confirmState(){
  $('Approve').checked=false;$('Apply').disabled=true;
  $('Approve').disabled=!review.some(row=>row.box?.checked);
}
function showReview(){
  $('Review').replaceChildren();
  for(const row of review){
    const article=node('article');$('Review').append(article);
    if(row.error){
      article.append(node('strong',row.name),node('p','Ausgelassen · '+row.error));continue;
    }
    const l=node('label'), box=node('input');box.type='checkbox';box.checked=true;box.onchange=confirmState;
    row.box=box;l.append(box,' '+row.name+' · '+row.count+' Änderungen');article.append(l);
    article.append(node('p','Fehler '+row.before.errors+' → '+row.after.errors+' · Warnungen '+row.before.warnings+' → '+row.after.warnings));
    if(!row.count) article.append(node('p','Nur Protokoll, keine geänderte Kopie.'));
    if(row.truncated) article.append(node('p','Prüfbericht gekürzt.'));
    row.steps.forEach((s,i)=>{
      article.append(node('p',(i+1)+'. '+actions[steps[i].action]+' · '+s.count+(s.pages.length?' auf S. '+s.pages.join(', '):'')));
      for(const [n,msg] of Object.entries(s.edge_check||{}))article.append(node('p','Seite '+n+' · '+msg));
      const skipped=Object.entries(s.skipped).map(([n,reasons])=>'S. '+n+' · '+(Array.isArray(reasons)?reasons:Object.keys(reasons)).join(', '));
      const warn=[s.remove_xmp&&'XMP entfällt',...s.remove_info_keys.map(k=>k+' entfällt'),...skipped.map(v=>'Ausgelassen · '+v)].filter(Boolean);
      if(warn.length){const p=node('p',warn.join('\n'));p.className='actWarn';article.append(p);}
    });
  }
  confirmState();
}
$('Plan').onclick=()=>task(async()=>{
  invalidate();status('Stapel wird geprüft …');
  review=await (await send(false)).json();showReview();
  status(review.filter(r=>!r.error).length+' von '+files.length+' Dateien geprüft. Keine automatische Druckfreigabe.');
});
$('Approve').onchange=()=>{$('Apply').disabled=!$('Approve').checked;};
$('Apply').onclick=()=>task(async()=>{
  status('Kopien und Berichte werden erstellt …');
  const response=await send(true),failed=Number(response.headers.get('X-PrintPilot-Failed'));
  const blob=await response.blob();
  download(blob,'PrintPilot-Stapel.zip');confirmState();
  const summary=JSON.parse(await (await resultEntry(blob,'Stapelbericht.json')).text());
  const output=node('div');
  output.append(node('strong','Nachprüfung der Ausgabe'));
  for(const row of summary.files){
    output.append(node('p',row.name+' · '+(row.error?'Ausgelassen · '+row.error:
      'Fehler '+row.before.errors+' → '+row.after.errors+' · Warnungen '+row.before.warnings+' → '+row.after.warnings+(row.truncated?' · Bericht gekürzt':''))));
  }
  $('Review').prepend(output);
  if(fromCurrent&&files[0]===currentPDF().file&&!failed&&summary.files[0]?.count){
    const changed=await reviewCopy(files[0],blob,'Aktionsliste angewendet',{entry:/^01-.*-Kopie[.]pdf$/});
    if(changed)choose([]);
  }
  status('ZIP erstellt. '+failed+' Fehler bei der Ausgabe. Details im Stapelbericht.');
});
try{
  const data=JSON.parse(localStorage.getItem(key)||'[]');
  if(Array.isArray(data)) saved=data.filter(p=>p&&typeof p.name==='string'&&Array.isArray(p.steps)&&p.steps.length&&p.settings);
}catch{status('Lokaler Speicher nicht verfügbar.');}
library();load(templates[0]);
