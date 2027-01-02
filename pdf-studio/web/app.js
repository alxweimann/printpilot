import {documentFacts,operatorTasks,taskTitle,lights,remedy,groupFindings,resultEntry,reviewText} from './preflight_help.mjs';
import {normalizedPoint} from './overlay.mjs';
const $ = id => document.getElementById(id);
const colors = {MediaBox:'#a5afc3',CropBox:'#a9a0ff',TrimBox:'#20a66b',BleedBox:'#e85c5c',ArtBox:'#db9e24'};
const labels = {MediaBox:'Medienrahmen',CropBox:'Sichtbereich',TrimBox:'Endformat',BleedBox:'Beschnitt',ArtBox:'Objektrahmen'};
const issueText = {TRIMBOX_MISSING:'TrimBox fehlt (Endformat nicht definiert)',BLEEDBOX_MISSING:'BleedBox fehlt',FORMAT_OUTSIDE_TOLERANCE:'Format außerhalb der Toleranz',INVALID_PAGE_GEOMETRY:'Ungültige Seitengeometrie',TRIMBOX_OUTSIDE_BLEEDBOX:'Endformat außerhalb des Beschnittrahmens',TRIMBOX_OUTSIDE_CROPBOX:'Endformat außerhalb des Sichtbereichs'};
let file=null, report=null, page=1, controller=null, version=0, imageURL=null, selectedObject=null, editDraft=null, editBusy=false;
const enabled = new Set(['TrimBox','BleedBox']);
const fmt=v=>Number(v).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
function el(tag, text, cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
function showStatus(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
function controls(busy){$('busy').hidden=!busy;$('prev').disabled=busy||!report||page<=1;$('next').disabled=busy||!report||page>=report.page_count;$('check').disabled=busy||!file;$('pageText').textContent=report?`${page} / ${report.page_count}`:'– / –';editBusy=busy;editControls();}
function clearImage(){if(imageURL){URL.revokeObjectURL(imageURL);imageURL=null;}$('preview').removeAttribute('src');$('paper').hidden=true;$('overlays').replaceChildren();}
async function request(path,signal){const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/pdf'},body:file,signal});if(!response.ok){let msg='PDF-Verarbeitung fehlgeschlagen.';try{msg=(await response.json()).error||msg;}catch{}throw Error(msg);}return response;}
function begin(){controller?.abort();controller=new AbortController();const id=++version;controls(true);return {id,signal:controller.signal};}
const defaultLevels={LOW_IMAGE_RESOLUTION:'warning',FONT_NOT_EMBEDDED:'error',BLEED_BOX_TOO_SMALL:'warning',BLEEDBOX_MISSING:'warning',ICC_OUTPUT_INTENT_MISSING:'warning',SPOT_COLOR:'info',OVERPRINT_ENABLED:'info',NOMINAL_TAC_HIGH:'warning',GRAPHICS_TRANSPARENCY:'info',TRANSPARENCY_GROUP:'info',IMAGE_MASK:'info'};
const ruleLabels={RGB_COLOR:'RGB-Farben',LOW_IMAGE_RESOLUTION:'Bildauflösung',FONT_NOT_EMBEDDED:'Fehlende Schrift',BLEED_BOX_TOO_SMALL:'Zu kleiner Beschnitt',BLEEDBOX_MISSING:'Fehlende BleedBox',ICC_OUTPUT_INTENT_MISSING:'Fehlender ICC-Verweis',SPOT_COLOR:'Sonderfarben',OVERPRINT_ENABLED:'Überdrucken',NOMINAL_TAC_HIGH:'Nominaler CMYK-Farbauftrag',GRAPHICS_TRANSPARENCY:'Transparenz',TRANSPARENCY_GROUP:'Transparenzgruppe',IMAGE_MASK:'Bildmaske'};
function profileDefaults(name){return {bleed_mm:3,image_ppi:name==='offset'?300:250,mono_ppi:600,tac_limit:null,rgb_level:name==='offset'?'warning':'info',levels:{...defaultLevels}};}
function readSettings(){const settings={levels:{}};for(const [id,key] of [['bleedLimit','bleed_mm'],['imageLimit','image_ppi'],['monoLimit','mono_ppi']]){const field=$(id);if(!field.checkValidity())throw Error('Bitte gültige Profilgrenzwerte eingeben.');settings[key]=Number(field.value);}if(!$('profileTac').checkValidity())throw Error('Ungültiger Farbauftragsgrenzwert.');settings.tac_limit=$('profileTac').value===''?null:Number($('profileTac').value);for(const field of $('ruleSettings').querySelectorAll('select')){if(field.dataset.rule==='RGB_COLOR')settings.rgb_level=field.value;else settings.levels[field.dataset.rule]=field.value;}return settings;}
function loadProfile(reset=false){const name=$('profile').value;$('profileDetails').hidden=!name;if(!name)return;const defaults=profileDefaults(name);let data=defaults;try{if(!reset){const saved=JSON.parse(localStorage.getItem('printpilot-profile-v1:'+name)||'null');if(saved&&typeof saved==='object')data={...defaults,...saved,levels:{...defaults.levels,...saved.levels}};}}catch{}$('bleedLimit').value=data.bleed_mm;$('imageLimit').value=data.image_ppi;$('monoLimit').value=data.mono_ppi;$('profileTac').value=data.tac_limit??'';$('ruleSettings').replaceChildren();for(const [rule,caption] of Object.entries(ruleLabels)){const label=el('label',caption);const select=el('select');select.dataset.rule=rule;for(const [value,title] of [['info','Hinweis'],['warning','Warnung'],['error','Fehler']]){const option=el('option',title);option.value=value;select.append(option);}select.value=rule==='RGB_COLOR'?data.rgb_level:data.levels[rule];if(!select.value)select.value=rule==='RGB_COLOR'?defaults.rgb_level:defaults.levels[rule];label.append(select);$('ruleSettings').append(label);}$('settingsStatus').textContent='';}
function targetQuery(){const params=new URLSearchParams();if($('profile').value){params.set('profile',$('profile').value);params.set('settings',JSON.stringify(readSettings()));}if(!$('tolerance').checkValidity())throw Error('Bitte gültige Formattoleranz eingeben.');params.set('tolerance',$('tolerance').value);if($('preset').value){const w=$('width').value,h=$('height').value;if(!$('width').checkValidity()||!$('height').checkValidity()||!w||!h)throw Error('Bitte gültige positive Maße eingeben.');params.set('width',w);params.set('height',h);}return '?'+params;}
$('profile').addEventListener('change',()=>loadProfile());$('saveProfile').addEventListener('click',()=>{try{localStorage.setItem('printpilot-profile-v1:'+$('profile').value,JSON.stringify(readSettings()));$('settingsStatus').textContent='Profil lokal in diesem Browser gespeichert.';}catch(e){$('settingsStatus').textContent=e.message;}});$('resetProfile').addEventListener('click',()=>{try{localStorage.removeItem('printpilot-profile-v1:'+$('profile').value);}catch{}loadProfile(true);$('settingsStatus').textContent='Standardwerte wiederhergestellt.';});loadProfile();
const inspector=$('inspector');
const dock=$('dock');
let tool=null;
function openTool(name){
  if(name&&!matchesProfile())return;
  tool=name;
  $('taskContext').hidden=true;
  inspector.querySelector('.activeTask')?.classList.remove('activeTask');
  document.body.dataset.tool=name||'';
  dock.hidden=!name;
  for(const button of $('tools').querySelectorAll('[data-tool]')){
    button.setAttribute('aria-pressed',String(button.dataset.tool===name));
    if(button.dataset.tool===name)$('toolTitle').textContent=button.textContent;
  }
  for(const section of dock.querySelectorAll('[data-panel]'))section.hidden=section.dataset.panel!==name;
  if(name!=='objects')$('objPanel').open=false;
  const details={impose:'imposeDetails',actions:'actPanel',color:'iccDetails'}[name];
  if(details)$(details).open=true;
  document.dispatchEvent(new CustomEvent('studio-tool',{detail:name}));
  const instructions={
    impose:'Bogenformat und Druckart wählen. Dann die Vorschau erstellen.',
    bleed:'Beschnitt in mm festlegen und die Kanten in der Vorschau prüfen.',
    pages:'Seitenaktion auswählen und die vorgeschlagenen Änderungen prüfen.',
    color:'Passende Profile wählen und die Farbänderungen prüfen.',
    actions:'Aktionsliste und Dateien wählen. Zuerst den Probelauf prüfen.',
    objects:'Zum Bearbeiten ein Objekt direkt im PDF anklicken.'
  };
  $('directHint').textContent=instructions[name]||'Rechts eine Meldung öffnen oder links ein Werkzeug wählen.';
  if(name==='bleed'){
    const missing=report.pages[page-1]?.boxes?.TrimBox?.source!=='defined';
    $('bleedPrerequisite').hidden=!missing;
  }
  if(name==='trim'){
    setupTrim();
    $('directHint').textContent='Endformat an der gestrichelten Linie kontrollieren.';
  }
  dock.scrollTop=0;
  drawOverlays();
  if(name&&matchMedia('(max-width:800px)').matches)dock.scrollIntoView({block:'start'});
}
$('closeTool').onclick=()=>openTool(null);
for(const button of $('tools').querySelectorAll('[data-tool]'))button.onclick=()=>openTool(button.dataset.tool);
new ResizeObserver(resize).observe($('canvas'));

let checkedQuery=null;
function matchesProfile(){
  try{return !!report&&targetQuery()===checkedQuery;}catch{return false;}
}
function updateFreshness(){
  const stale=report&&!matchesProfile();
  const ready=!!report&&!stale;
  $('check').textContent=stale?'Jetzt prüfen':'Erneut prüfen';
  $('check').classList.toggle('primary',!!stale);
  $('check').hidden=!file;
  $('inspector').classList.toggle('waiting',!file);
  $('profileChanged').hidden=!stale;
  $('directBar').hidden=!ready;
  for(const b of $('tools').children)if(b.id!=='directSample')b.disabled=!ready;
  $('tools').inert=!ready;
  for(const section of inspector.querySelectorAll('[data-panel="report"]'))section.hidden=!!stale;
  if(!ready&&tool)openTool(null);
  if(ready&&!tool)$('directHint').textContent='Rechts die erste Meldung bearbeiten oder links ein Werkzeug wählen.';
  if(ready)$('bleedPrerequisite').hidden=report.pages[page-1]?.boxes?.TrimBox?.source==='defined';
}
const settingsPanel=$('profile').closest('section');
for(const event of ['change','input'])settingsPanel.addEventListener(event,updateFreshness);
$('resetProfile').addEventListener('click',updateFreshness);
updateFreshness();

export function openSelection(mode='select'){
  if(!matchesProfile()||$('paper').hidden)return false;
  openTool('objects');
  $('objPanel').open=true;
  $('objTool').value=mode;
  $('objTool').dispatchEvent(new Event('change'));
  return true;
}
$('bleedSetTrim').onclick=()=>openTool('trim');
$('directSelect').onclick=()=>openSelection();
$('directSample').onclick=()=>openSelection('sample');
$('directBleed').onclick=()=>{
  if(!matchesProfile())return;
  openTool('bleed');
  $('bleedDetails').open=true;
  document.dispatchEvent(new CustomEvent('direct-bleed',{detail:report.preflight?.settings.bleed_mm}));
  if(!$('bleedPrerequisite').hidden)reveal('bleedSetTrim');else reveal('bleedMode');
};
function choose(id,value){
  $(id).value=value;
  $(id).dispatchEvent(new Event('input'));
  $(id).dispatchEvent(new Event('change'));
}
function reveal(id){
  const element=$(id);
  for(let parent=element.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
  element.scrollIntoView({block:'center'});
  element.focus({preventScroll:true});
}
async function resolveFinding(f,action){
  const original=report;
  if(tool==='impose')openTool(null);
  if(!matchesProfile()){openTool(null);return;}
  if(f.page&&page!==f.page)await move(f.page-page);
  if(original!==report||(f.page&&page!==f.page)||!matchesProfile())return;
  const settings=report.preflight.settings;
  switch(action){
    case 'white':
    case 'hair':
      openTool('objects');
      $('objPanel').open=true;
      if($('objControls').disabled)return;
      if(action==='hair')choose('objWidth','0.25');
      choose('objAction',action);
      choose('objScope','page');
      $('objAction').dispatchEvent(new Event('input',{bubbles:true}));
      reveal('objLive');
      $('objLive').click();
      break;
    case 'edge':
      openTool('bleed');
      $('bleedDetails').open=true;
      document.dispatchEvent(new CustomEvent('direct-bleed',{detail:settings.bleed_mm}));
      reveal('edgeInspect');
      if($('bleedPages').value==='current')$('edgeInspect').click();
      break;
    case 'mirror':
    case 'bleed':
      openTool('bleed');
      $('bleedDetails').open=true;
      if(action==='mirror')document.dispatchEvent(new CustomEvent('preflight-bleed-preview',{detail:settings.bleed_mm}));
      else reveal('bleedMode');
      break;
    case 'rgb':
    case 'intent':
    case 'icc':
      openTool('color');
      $('iccDetails').open=true;
      if(action!=='icc')choose('pdfColorMode',action==='rgb'?'rgb_all':'assign_output_intent');
      reveal(action==='rgb'?'iccSource':'iccDestination');
      break;
    case 'limit':
      openTool('color');
      $('pcPanel').open=true;
      if(!$('pcFields').disabled){
        choose('pcMode','limit');
        choose('pcKind','all');
        choose('pcLimit',settings.tac_limit);
      }
      reveal('pcLimit');
      break;
    case 'cut':$('directCut').click();break;
    case 'image':
      if(openSelection()){
        selectedObject=f.object_id;
        drawObjects();drawOverlays();
        $('directHint').textContent='Markiertes Bild anklicken und Größe prüfen. Das Layout kann sich ändern.';
      }
      break;
    case 'objects':
      openTool('objects');
      $('objPanel').open=true;
      $('objPlates').open=true;
      $('objPlates').scrollIntoView({block:'start'});
      break;
    case 'define':openTool('trim');break;
    case 'target':
      openTool(null);
      $('settings').open=true;reveal('preset');
      break;
    case 'trim':
      openTool('pages');
      choose('editOperation','trim');
      reveal('prepareEdit');
      if(!$('prepareEdit').disabled)await prepareEdit();
      break;
    case 'boxes':openTool('pages');break;
  }
}

function drawFindings(target,pf){
  const sorted=operatorTasks(groupFindings(pf.findings));
  const totals=sorted.reduce((a,f)=>{a[f.severity]=(a[f.severity]||0)+1;return a;},{});
  const summary=el('div',null,'pf-summary');
  summary.setAttribute('role','group');
  summary.setAttribute('aria-label','Befunde filtern');
  const label=el('strong',pf.report_truncated?'Bericht unvollständig':totals.error?'Vor dem Druck korrigieren':totals.warning?'Bitte vor dem Druck prüfen':'Keine kritischen Befunde gemeldet','pf-label');
  const filters=el('div',null,'pf-filters');
  summary.append(label,filters);
  target.append(summary);
  if(pf.report_truncated){
    const checks=Object.values(pf.checks);
    const total=key=>checks.reduce((n,c)=>n+c[key],0);
    target.prepend(el('div',pf.sampled_pages?'Erfasst · '+total('errors')+' Fehler und '+total('warnings')+' Warnungen. Die Liste zeigt nur einen Teil der Treffer.':'Berichtsgrenze erreicht. Ergebnis unvollständig.','result error'));
  }
  if(!pf.sampled_pages)target.prepend(el('div','Für erweiterte Prüfungen bitte PDF-Dienst 8.0 starten und neu verbinden.','result'));
  target.append(el('p','Farbe wählen, um Meldungen zu filtern','small muted'));
  const all=el('button','Alle anzeigen','pf-all');
  all.hidden=true;
  target.append(all);
  let filter=null;
  function refresh(){
    for(const button of filters.children)button.setAttribute('aria-pressed',String(filter===button.dataset.level));
    all.hidden=!filter;
    items=sorted.filter(f=>!filter||f.severity===filter);
    index=0;
    list.replaceChildren();
    append();
  }
  all.onclick=()=>{filter=null;refresh()};
  for(const [key,level] of Object.entries(lights)){
    const button=el('button',null,'pf-light pf-'+key);
    button.dataset.level=key;
    button.disabled=!totals[key];
    button.setAttribute('aria-pressed','false');
    button.append(el('strong',String(totals[key]||0)),el('span',level.label));
    button.onclick=()=>{filter=filter===key?null:key;refresh()};
    filters.append(button);
  }
  let items=sorted;
  if(!items.length&&!pf.report_truncated)target.append(el('div','Keine Befunde in den geprüften Bereichen.','result good'));
  const list=el('div'),more=el('button',null,'button wide');
  target.append(list,more);
  let index=0;
  function append(){
    const end=Math.min(items.length,index+30);
    for(;index<end;index++){
      const task=items[index],entries=task.entries;
      const row=el('details',null,'task pf-'+task.severity);
      const heading=el('summary');
      const count=entries.length>1?entries.length+' Seiten':entries[0].page?'Seite '+entries[0].page:'Dokument';
      heading.append(el('span',lights[task.severity].label+' · '+count+(task.count>1?' · '+task.count+' Treffer':''),'taskMeta'),el('strong',taskTitle(entries[0])));
      const body=el('div',null,'taskBody');
      row.append(heading,body);
      let at=Math.max(0,entries.findIndex(f=>f.page===page));
      function show(){
        const f=entries[at],p=report.pages[f.page-1];
        const [advice,caption,action]=remedy(f,report);
        body.replaceChildren();
        if(entries.length>1){
          const select=el('select');
          select.setAttribute('aria-label','Betroffene Seite');
          entries.forEach((v,i)=>select.append(new Option('Seite '+v.page+' · '+v.occurrences+' Treffer',i,false,i===at)));
          select.onchange=async()=>{
            at=Number(select.value);
            const n=entries[at].page;
            if(tool==='impose')openTool(null);
            if(n!==page)await move(n-page);
            if(row.isConnected)show();
          };
          body.append(select);
        }
        let text=advice,label=caption;
        if(f.code==='TRIMBOX_MISSING'&&p?.boxes){
          const mm=p.boxes.CropBox.size_mm.map(n=>Number(n).toLocaleString('de-DE',{maximumFractionDigits:2})).join(' × ');
          text='Der sichtbare Bereich misst '+mm+' mm. Prüfe, ob das dem bestellten Endformat entspricht. Schnittmarken und Beschnitt gehören nicht dazu.';
          label='Endformat festlegen';
        }
        if(action==='mirror')label='Beschnitt in der Vorschau prüfen';
        if(action==='rgb')label='CMYK-Profile wählen';
        body.append(el('p',text));
        if(action){
          const fix=el('button',label,'primary wide');
          fix.onclick=async()=>{
            await resolveFinding(f,action);
            if(tool&&row.isConnected){
              row.classList.add('activeTask');
              $('taskContext').textContent=taskTitle(f)+(f.page?' · Seite '+f.page:'');
              $('taskContext').hidden=false;
            }
          };
          body.append(fix);
        }else if(['FONT_NOT_EMBEDDED','CONTENT_SCAN_INCOMPLETE','LOW_IMAGE_RESOLUTION'].includes(f.code)){
          const replace=el('button','Neu exportierte PDF prüfen','wide');
          replace.onclick=()=>$('file').click();
          body.append(replace);
        }
        if(f.page&&page!==f.page){
          const jump=el('button','Seite '+f.page+' anzeigen','taskLink');
          jump.onclick=async()=>{if(tool==='impose')openTool(null);await move(f.page-page);if(row.isConnected)show();};
          body.append(jump);
        }
      }
      row.ontoggle=()=>{
        if(!row.open)return;
        for(const other of list.querySelectorAll('details[open]'))if(other!==row)other.open=false;
        show();
      };
      list.append(row);
      if(index===0&&task.severity!=='info'){row.open=true;show();}
    }
    more.hidden=index===items.length;
    more.textContent='Weitere Meldungen ('+(items.length-index)+')';
  }
  more.onclick=append;
  append();
}
async function inspect(reset=false){if(!file)return;$('review').hidden=true;reviewId++;let query;try{query=targetQuery();}catch(e){showStatus(e.message,true);return;}clearEdit();report=null;drawReport();const ctx=begin();clearImage();$('empty').hidden=true;try{const response=await request('/api/inspect'+query,ctx.signal);const data=await response.json();if(ctx.id!==version)return;checkedQuery=query;report=data;selectedObject=null;clearEdit();if(reset)page=1;page=Math.min(page,report.page_count);drawReport();if(matchesProfile()){$('settings').open=false;inspector.scrollTop=0;}await loadPreview(ctx);}catch(e){if(ctx.id===version&&e.name!=='AbortError'){report=null;drawReport();openTool(null);$('empty').hidden=false;showStatus(e.message,true);}}finally{if(ctx.id===version)controls(false);}}
export async function selectFile(selected,startPage=1){if(!selected)return;reviewId++;$('review').hidden=true;document.dispatchEvent(new CustomEvent('pdf-file-selected',{detail:selected}));controller?.abort();version++;clearImage();report=null;selectedObject=null;clearEdit();page=startPage;file=null;openTool(null);$('filename').textContent='Kein Dokument geöffnet';drawReport();if(selected.size===0||selected.size>100*1024*1024){$('empty').hidden=false;controls(false);showStatus('Datei fehlt oder überschreitet 100 MiB.',true);return;}file=selected;$('filename').textContent=selected.name;await inspect(false);}
async function loadPreview(ctx){const current=report?.pages[page-1];if(!current?.boxes){clearImage();showStatus('Keine Vorschau: ungültige Seitengeometrie.',true);return;}let response;try{response=await request('/api/preview?page='+page,ctx.signal);const blob=await response.blob();if(ctx.id!==version)return;clearImage();imageURL=URL.createObjectURL(blob);$('preview').src=imageURL;await $('preview').decode();if(ctx.id!==version)return;$('paper').hidden=false;$('empty').hidden=true;resize();showStatus(`${report.page_count} Seite${report.page_count===1?'':'n'} · PDF ${report.pdf_version.replace('%PDF-','')}`);drawOverlays();}catch(e){if(ctx.id===version&&e.name!=='AbortError'){clearImage();showStatus(e.message,true);}}}
async function move(delta){if(!report||page+delta<1||page+delta>report.page_count)return;const ctx=begin();page+=delta;$('taskContext').hidden=true;inspector.querySelector('.activeTask')?.classList.remove('activeTask');if(tool==="trim")setupTrim();selectedObject=null;clearEdit();clearImage();drawReport();controls(true);try{await loadPreview(ctx);}finally{if(ctx.id===version)controls(false);}}

let renderedReport;
function drawPreflight(){if(report===renderedReport)return;renderedReport=report;const root=$('preflight');root.replaceChildren();
  const target=el('details');
  target.append(el('summary','Prüfumfang und technische Details'));const pf=report?.preflight;if(!pf){root.textContent=report?'Nur Geometrie geprüft.':'Noch keine Datei geprüft.';return;}
  const rules={hairline:'Linienstärke',geometry:'Geometrie',bleed_box:'Beschnittrahmen',color:'Farben',fonts:'Schriften',image_resolution:'Bildauflösung',transparency:'Transparenz',overprint:'Überdrucken',output_intent:'Output Intent',pdfx:'PDF/X-Konformität',nominal_tac:'Nominaler CMYK-Farbauftrag',ink_coverage:'Gesamtfarbauftrag (RIP)',bleed_artwork:'Bildbeschnitt'};
  drawFindings(root,pf);
  root.append(target);
  target.append(el('p',`Bildgrenze: ${pf.settings.image_ppi} ppi · Beschnittrahmen: ${pf.settings.bleed_mm} mm`,'small muted'));
  for(const [rule,check] of Object.entries(pf.checks)){const line=el('div',null,'check-line');line.append(el('span',rules[rule]||rule),el('span',check.coverage==='not_checked'?'Nicht geprüft':check.coverage==='partial'?'Teilprüfung':'Geprüft','small muted'));target.append(line);}
  for(const intent of pf.output_intents||[]){target.append(el('p',`Output Intent: ${intent.icc?.description||intent.identifier||'Unbenannt'} · ${intent.icc_status==='parsed'?'ICC erkannt':'ICC nicht verifiziert'}`,'small muted'));}for(const spot of pf.spot_definitions?.filter(v=>v.page===page)||[]){target.append(el('p',`Sonderfarbe: ${spot.names.join(', ')} · ${spot.alternate_color_space} alternativ · Tint-Funktion ${spot.tint_function_type??'unbekannt'}${spot.reserved_names.length?' · reservierte Sonderfarbe':''}`,'small muted'));}const nominal=pf.nominal_cmyk_samples?.filter(v=>v.page===page)||[];if(nominal.length)target.append(el('p',`Höchster erfasster nominaler CMYK-Objektwert auf dieser Seite: ${fmt(Math.max(...nominal.map(v=>v.nominal_tac_percent)))} % (kein RIP-Gesamtfarbauftrag).`,'small muted'));
}

function drawObjects(){const target=$('objects');target.replaceChildren();const objects=report?.preflight?.objects;if(!objects){target.textContent='Kein Objektbericht vorhanden.';return;}const kind=$('objectKind').value,items=objects.filter(o=>o.page===page&&(kind==='all'||o.kind===kind));target.append(el('p',`${items.length} erkannte Objekte bzw. Maloperationen`, 'small muted'));const list=el('div',null,'object-list');for(const o of items.slice(0,300)){const title=o.kind==='image'?`Bild ${o.name} · ${o.ppi.map(fmt).join(' × ')} ppi`:o.kind==='text'?`Text · ${o.font||'Schrift unbekannt'} · ${o.embedding==='embedded'?'Dateiverweis vorhanden':o.embedding==='not_embedded'?'nicht eingebettet':'ungeprüft'}`:`Vektor · ${o.families.join(' / ')}`;const row=el('button',title,'object-row');row.type='button';row.title=o.id;row.setAttribute('aria-pressed',String(selectedObject===o.id));row.addEventListener('click',()=>{selectedObject=selectedObject===o.id?null:o.id;drawObjects();drawOverlays();});list.append(row);}target.append(list);if(items.length>300)target.append(el('p','Erste 300 Einträge angezeigt.','small muted'));if(selectedObject&&items.some(o=>o.id===selectedObject&&!o.corners_pdf))target.append(el('p','Für dieses Objekt ist noch keine Positionsmarkierung verfügbar.','small muted'));}
function drawProposals(){const target=$('proposals');target.replaceChildren();const plan=report?.correction_plan;if(!plan){target.textContent='Noch keine Korrekturplanung.';return;}const actions=plan.actions.filter(a=>a.page===page);if(!actions.length){target.textContent='Kein sicher eingrenzbarer Formatvorschlag auf dieser Seite.';return;}for(const a of actions){const item=el('div',null,'proposal');item.append(el('strong','TrimBox normalisieren'),el('p',`Soll: ${a.target_mm.map(fmt).join(' × ')} mm`),el('p',`Änderung: ${a.delta_mm.map(fmt).join(' / ')} mm`),el('p','Nur Vorschlag. Motiv bleibt unverändert; Inhalt und Beschnitt müssen vor Freigabe geprüft werden.','small muted'));target.append(item);}}
$('objectKind').addEventListener('change',()=>{selectedObject=null;drawObjects();drawOverlays();});
function editControls(){const op=$('editOperation').value;$('rotationOptions').hidden=op!=='rotate';$('blankOptions').hidden=op!=='insert_blank';$('prepareEdit').disabled=editBusy||!report||!file||(op==='trim'&&!report.correction_plan?.actions.length);$('applyEdit').disabled=editBusy||!report||!file||!editDraft||!$('approveEdit').checked;for(const id of ['editOperation','editDegrees','blankWidth','blankHeight'])$(id).disabled=editBusy;}
function clearEdit(){editDraft=null;$('editSummary').replaceChildren();$('approveEdit').checked=false;$('approvalLabel').hidden=true;editControls();}
function editOptions(){const operation=$('editOperation').value;if(operation==='trim'){const first=report.correction_plan.actions[0];return {operation,target:first.target_mm,tolerance:report.tolerance_mm};}if(operation==='rotate')return {operation,page,degrees:Number($('editDegrees').value)};if(operation==='remove_blank')return {operation,page};if(!$('blankWidth').checkValidity()||!$('blankHeight').checkValidity())throw Error('Gültiges Leerseitenformat eingeben.');return {operation,position:page,size_mm:[$('blankWidth').value,$('blankHeight').value]};}
function editQuery(options,source){const params=new URLSearchParams({options:JSON.stringify(options),source});const pf=report?.preflight;if(pf){params.set('profile',pf.profile);const {bleed_mm,image_ppi,mono_ppi,rgb_level,levels,tac_limit}=pf.settings;params.set('settings',JSON.stringify({bleed_mm,image_ppi,mono_ppi,rgb_level,levels,tac_limit}));}return params;}
async function prepareEdit(){if(!report||!file)return;clearEdit();let options;try{options=editOptions();}catch(e){showStatus(e.message,true);return;}const ctx=begin(),params=editQuery(options,report.source_sha256);try{const response=await request('/api/edit-plan?'+params,ctx.signal),data=await response.json();if(ctx.id!==version)return;editDraft={token:data.token,params:params.toString()};const actions=data.plan.actions;$('editSummary').append(el('p',`${actions.length} geplante Änderung${actions.length===1?'':'en'}`,'small muted'));for(const action of actions){let message=action.operation==='set_trim_box'?`Seite ${action.page}: TrimBox → ${action.target_mm.map(fmt).join(' × ')} mm`:action.operation==='rotate_page'?`Seite ${action.page}: ${action.before}° → ${action.after}°`:action.operation==='insert_blank'?`Leerseite an Position ${action.position}: ${action.size_mm.map(fmt).join(' × ')} mm`:`Leere Seite ${action.page} entfernen`;$('editSummary').append(el('div',message,'proposal'));}$('approvalLabel').hidden=false;showStatus('Korrekturplan erstellt. Bitte Änderungen prüfen und bestätigen.');}catch(e){if(ctx.id===version&&e.name!=='AbortError')showStatus(e.message,true);}finally{if(ctx.id===version)controls(false);}}
async function applyEdit(){if(!editDraft||!$('approveEdit').checked)return;const ctx=begin(),params=new URLSearchParams(editDraft.params);params.set('token',editDraft.token);params.set('approve','1');try{const response=await request('/api/edit?'+params,ctx.signal),blob=await response.blob();if(ctx.id!==version)return;const url=URL.createObjectURL(blob),link=el('a');link.href=url;link.download=file.name.replace(/\.pdf$/i,'')+'-korrigiert.zip';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);clearEdit();await reviewCopy(file,blob,'Seiten bearbeitet');}catch(e){if(ctx.id===version&&e.name!=='AbortError'){clearEdit();showStatus(e.message,true);}}finally{if(ctx.id===version)controls(false);}}
for(const id of ['editOperation','editDegrees','blankWidth','blankHeight'])$(id).addEventListener('change',clearEdit);$('approveEdit').addEventListener('change',editControls);$('prepareEdit').addEventListener('click',prepareEdit);$('applyEdit').addEventListener('click',applyEdit);
export function currentPDF(){return {file,report,page};}
function drawInfo(){
  const panel=$('pdfInfo');
  panel.hidden=!report;
  if(!report){$('infoDetails').open=false;return;}
  const facts=documentFacts(report,page);
  $('infoPage').textContent=facts.header;
  $('infoScope').textContent=facts.scope;
  const rows=(id,values)=>{
    const node=$(id);
    node.replaceChildren();
    for(const [key,value,warn] of values){
      const detail=el('dd',value,warn?'attention':'');
      detail.title=value;
      node.append(el('dt',key),detail);
    }
  };
  rows('pageFacts',facts.pageRows);
  rows('documentFacts',facts.rows);
  $('infoDetails').querySelector('summary').textContent=report.preflight?.fonts.length?'Schriftnamen und technische Details':'Technische Details';
  rows('extraFacts',facts.details);
}
function drawReport(){drawInfo();document.dispatchEvent(new Event("pdf-report-changed"));const current=report?.pages[page-1];$('boxes').replaceChildren();$('results').replaceChildren();$('bleed').textContent='';drawPreflight();updateFreshness();drawObjects();drawProposals();editControls();if(!current){$('results').textContent='Noch keine Datei geprüft.';return;}
  for(const [name,box] of Object.entries(current.boxes||{})){const item=el('label');const input=el('input');input.type='checkbox';input.checked=enabled.has(name);input.setAttribute('aria-label',name+' anzeigen');input.addEventListener('change',()=>{input.checked?enabled.add(name):enabled.delete(name);drawOverlays();});const swatch=el('span',null,'swatch');swatch.style.setProperty('--box-color',colors[name]);const info=el('span',`${box.size_mm.map(fmt).join(' × ')} mm${box.source.startsWith('default:')?' · Ersatz':''}`,'box-info');item.title=labels[name];item.append(input,swatch,el('span',name),info);$('boxes').append(item);}
  if(current.bleed_box_margins_mm_pdf_left_bottom_right_top){$('bleed').textContent='Box-Abstände (PDF-Koordinaten L/U/R/O): '+current.bleed_box_margins_mm_pdf_left_bottom_right_top.map(fmt).join(' / ')+' mm. Kein Nachweis für vorhandenen Bildbeschnitt.';}
  if(current.issues.length===0)$('results').append(el('div','Keine Geometriehinweise auf dieser Seite.','result good'));
  for(const issue of current.issues)$('results').append(el('div',issueText[issue]||issue.replace('_OUTSIDE_MEDIABOX',' außerhalb MediaBox'),'result'));
  const plan=current.trim_plan;if(plan){const actual=current.boxes.TrimBox.size_mm.map(fmt).join(' × ');$('results').append(el('p',`Ist: ${actual} mm`),el('p',`Soll: ${plan.target_display_mm.map(fmt).join(' × ')} mm`),el('p',`Soll − Ist: ${plan.delta_display_mm.map(fmt).join(' / ')} mm`),el('div',plan.within_tolerance?'Innerhalb der Formattoleranz':'Außerhalb der Formattoleranz',plan.within_tolerance?'result good':'result'));}
  $('results').append(el('p','Keine automatische Korrektur oder Produktionsfreigabe.','small muted'));
}
function drawOverlays(){const layer=$('overlays');layer.replaceChildren();const current=report?.pages[page-1];if(!current?.boxes||$('paper').hidden)return;const media=current.boxes.MediaBox.coordinates_pdf.map(Number);const [w,h]=current.boxes.MediaBox.size_mm.map(Number),img=$('preview');if(Math.abs(img.naturalWidth/img.naturalHeight-w/h)>Math.max(0.005,2/img.naturalHeight)){showStatus('Vorschauformat weicht vom Medienrahmen ab; Rahmen ausgeblendet.',true);return;}
  for(const [name,box] of Object.entries(current.boxes)){if(!enabled.has(name))continue;const [x0,y0,x1,y1]=box.coordinates_pdf.map(Number);const a=normalizedPoint(x0,y0,media,current.rotation),b=normalizedPoint(x1,y1,media,current.rotation);const frame=el('div',null,'box-outline');frame.dataset.box=name;Object.assign(frame.style,{left:Math.min(a[0],b[0])*100+'%',top:Math.min(a[1],b[1])*100+'%',width:Math.abs(a[0]-b[0])*100+'%',height:Math.abs(a[1]-b[1])*100+'%'});frame.style.setProperty('--box-color',colors[name]);layer.append(frame);}
  if(tool==='trim'&&trimBox){
    const [x,y,w,h]=trimBox;
    const frame=el('div',null,'trimPreview');
    Object.assign(frame.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});
    layer.append(frame);
  }
  const object=report?.preflight?.objects?.find(o=>o.id===selectedObject&&o.page===page);if(object?.corners_pdf){const corners=object.corners_pdf.map(([x,y])=>normalizedPoint(x,y,media,current.rotation));const xs=corners.map(v=>v[0]),ys=corners.map(v=>v[1]);const loX=Math.min(...xs),loY=Math.min(...ys),hiX=Math.max(...xs),hiY=Math.max(...ys);const marker=el('div',null,'object-mark');Object.assign(marker.style,{left:loX*100+'%',top:loY*100+'%',width:(hiX-loX)*100+'%',height:(hiY-loY)*100+'%'});layer.append(marker);}}

function resize(){const img=$('preview');if(!img.naturalWidth)return;const canvas=$('canvas'),fit=Math.min((canvas.clientWidth-56)/img.naturalWidth,(canvas.clientHeight-56)/img.naturalHeight);const scale=$('zoom').value==='fit'?Math.max(.05,fit):Number($('zoom').value)/100;$('paper').style.width=Math.round(img.naturalWidth*scale)+'px';}
$('file').addEventListener('change',e=>{const selected=e.target.files[0];e.target.value='';selectFile(selected);});$('preset').addEventListener('change',()=>{const v=$('preset').value,custom=v==='custom';$('width').disabled=$('height').disabled=!custom;if(v&&!custom){[$('width').value,$('height').value]=v.split(',');}else if(!v){$('width').value=$('height').value='';}});$('check').addEventListener('click',()=>inspect());$('prev').addEventListener('click',()=>move(-1));$('next').addEventListener('click',()=>move(1));$('zoom').addEventListener('change',resize);window.addEventListener('resize',resize);const canvas=$('canvas');canvas.addEventListener('dragover',e=>{e.preventDefault();canvas.classList.add('drag');});canvas.addEventListener('dragleave',()=>canvas.classList.remove('drag'));canvas.addEventListener('drop',e=>{e.preventDefault();canvas.classList.remove('drag');selectFile(e.dataTransfer.files[0]);});

let trimBox=null;
function setupTrim(){
  const box=report?.pages[page-1]?.boxes?.TrimBox;
  $('trimMode').value='crop';
  $('trimRange').value='one';
  if(box?.source==='defined'){
    const crop=report.pages[page-1].boxes.CropBox;
    const centered=[0,1].every(i=>{
      const mid=b=>Number(b.coordinates_pdf[i])+Number(b.coordinates_pdf[i+2]);
      return Math.abs(mid(box)-mid(crop))<0.0001;
    });
    if(centered){
      $('trimMode').value='custom';
      [$('trimW').value,$('trimH').value]=box.size_mm.map(n=>Number(n).toFixed(5));
    }
  }
  updateTrim();
}
function updateTrim(){
  trimBox=null;
  const item=report?.pages[page-1],crop=item?.boxes?.CropBox;
  const fixed=$('trimMode').value==='crop';
  $('trimApply').disabled=true;

  $('trimNote').textContent='Keine gültige Seitengeometrie.';
  if(!crop){drawOverlays();return;}
  const fields=[$('trimW'),$('trimH')];
  fields.forEach((f,i)=>{
    f.disabled=fixed;
    if(fixed)f.value=Number(crop.size_mm[i]).toFixed(3);
  });
  const [cw,ch]=crop.size_mm.map(Number);
  const [w,h]=fixed?[cw,ch]:fields.map(f=>f.valueAsNumber);
  if(!fixed&&(fields.some(f=>!f.checkValidity())||w>cw+.00003||h>ch+.00003)){
    $('trimNote').textContent='Das Endformat muss in den Sichtbereich passen.';
  }else{
    const media=item.boxes.MediaBox.coordinates_pdf.map(Number);
    const [l,b,r,t]=crop.coordinates_pdf.map(Number);
    const [x,y]=normalizedPoint(l,b,media,item.rotation),[u,v]=normalizedPoint(r,t,media,item.rotation);
    const dw=Math.abs(u-x)*w/cw,dh=Math.abs(v-y)*h/ch;
    trimBox=[(x+u-dw)/2,(y+v-dh)/2,dw,dh];
    const legacy=document.documentElement.dataset.trim==='no';
    $('trimNote').textContent=legacy?'Zum Setzen bitte PDF-Dienst 7.7 starten und neu verbinden.':
      'Seite '+page+' · '+fmt(w)+' × '+fmt(h)+' mm'+($('trimRange').value==='all'?(fixed?' · je Seite eigener Sichtbereich':' · gleiches Maß auf allen Seiten'):'');
    $('trimApply').disabled=legacy;
  }
  drawOverlays();
}
for(const id of ['trimMode','trimW','trimH','trimRange'])$(id).oninput=updateTrim;

$('trimApply').onclick=async()=>{
  if(!trimBox||!matchesProfile()||editBusy)return;
  const options={operation:'define_trim',page:$('trimRange').value==='one'?page:0};
  if($('trimMode').value==='custom')options.size_mm=[$('trimW').value,$('trimH').value];
  const params=editQuery(options,report.source_sha256),ctx=begin();
  dock.inert=true;
  settingsPanel.inert=true;
  $('tools').inert=true;
  try{
    const plan=await (await request('/api/edit-plan?'+params,ctx.signal)).json();
    if(ctx.id!==version||tool!=='trim')return;
    params.set('token',plan.token);
    params.set('approve','1');
    params.set('copy','1');
    const blob=await (await request('/api/edit?'+params,ctx.signal)).blob();
    if(ctx.id!==version)return;
    if(blob.type!=='application/pdf')throw Error('Bitte PDF-Dienst 7.7 verwenden.');
    const source=file;
    await reviewCopy(source,blob,'TrimBox gesetzt',{archive:false,followTrim:true});
  }catch(e){if(ctx.id===version)$('trimNote').textContent=e.message;}
  finally{
    settingsPanel.inert=dock.inert=false;
    $('tools').inert=!matchesProfile();
    if(ctx.id===version)controls(false);
  }
};
function suggestBleed(){
      $('reviewNext').textContent='Beschnitt in der Vorschau prüfen';
      $('reviewNext').hidden=false;
      $('reviewNext').onclick=()=>$('directBleed').click();
      if(report.preflight?.settings.bleed_mm>0&&report.preflight.settings.bleed_mm<=30){
        $('reviewNext').onclick=()=>resolveFinding({page},'mirror');
      }else $('reviewNext').textContent='Beschnitt einstellen';
}

// Validate the new copy under the same settings before replacing the workspace.
// A late result must never replace a different document or a newer revision.
let reviewId=0;
function reviewBanner(title,body,save=false){
  $('reviewTitle').textContent=title;
  $('reviewBody').textContent=body;
  $('reviewSave').hidden=!save;
  $('reviewUndo').hidden=!save;
  $('reviewNext').hidden=true;
  $('review').hidden=false;
  inspector.scrollTop=0;
}
$('reviewSave').onclick=()=>$('objSave').click();
$('reviewUndo').onclick=()=>$('objUndo').click();
export async function reviewCopy(original,result,label,{archive=true,sheet=false,followTrim=false,entry='corrected.pdf'}={}){
  if(original!==file||!matchesProfile())return false;
  const before=report,query=checkedQuery,ticket=++reviewId;
  const current=()=>ticket===reviewId&&file===original&&report===before&&matchesProfile();
  reviewBanner(label+' · Nachprüfung läuft','Die bisherige PDF bleibt bis zum Prüfergebnis geöffnet.');
  try{
    const pdf=archive?await resultEntry(result,sheet?'imposed.pdf':entry):result;
    if(!current())return false;
    if(!pdf.size||pdf.size>100*1024*1024||pdf.type!=='application/pdf')throw Error('Keine gültige Arbeitskopie bis 100 MiB erhalten.');
    const params=new URLSearchParams(query);
    if(sheet){params.delete('width');params.delete('height');}
    const r=await fetch('/api/inspect?'+params,{method:'POST',headers:{'Content-Type':'application/pdf'},body:pdf});
    if(!r.ok)throw Error((await r.json()).error||'Prüfung fehlgeschlagen.');
    const after=await r.json();
    if(!current())return false;
    if(!after.pages?.length||!after.source_sha256)throw Error('Prüfbericht unvollständig.');
    if(sheet){
      reviewBanner('Druckbogen geprüft · '+after.page_count+' Seite(n)',reviewText(null,after)+'. Bogen ohne Nutzen-Zielformat geprüft. Das Quelldokument bleibt geöffnet.');
      const list=el('details');
      list.append(el('summary','Bogenbefunde anzeigen'));
      for(const f of groupFindings(after.preflight?.findings||[]).slice(0,100)){
        list.append(el('p',(f.page?'S. '+f.page+' · ':'')+lights[f.severity].label+' · '+(issueText[f.code]||f.message)+' × '+f.occurrences,'pf-'+f.severity));
      }
      if(groupFindings(after.preflight?.findings||[]).length>100)list.append(el('p','Erste 100 Gruppen angezeigt.'));
      if(!after.preflight)list.append(el('p',after.pages.reduce((n,p)=>n+p.issues.length,0)+' Geometriehinweise'));
      $('reviewBody').append(list);
      return true;
    }
    const next=new File([pdf],original.name.replace(/(-Kopie)?\.pdf$/i,'')+'-Kopie.pdf',{type:'application/pdf'});
    document.dispatchEvent(new CustomEvent('working-copy',{detail:next}));
    document.dispatchEvent(new CustomEvent('pdf-file-selected',{detail:next}));
    const ctx=begin();
    clearImage();
    file=next;report=after;page=Math.min(page,after.page_count);selectedObject=null;
    $('filename').textContent=next.name;
    openTool(null);clearEdit();drawReport();
    reviewBanner(label+' · erneut geprüft',reviewText(before,after),true);
    if(followTrim&&report.pages[page-1]?.issues.includes('BLEEDBOX_MISSING')&&!after.preflight)suggestBleed();
    try{await loadPreview(ctx);}finally{if(ctx.id===version)controls(false);}
    return file===next;
  }catch(e){
    if(current())reviewBanner('Nachprüfung fehlgeschlagen','Bisheriger Stand bleibt geöffnet. '+e.message);
    return false;
  }
}

// Give the operator a direct route to a setting without silently changing it.
const policyFields={bleedStatus:'bleedWorkingCopy',imposeStatus:'imposeWorkingCopy',objStatus:'objCopy',iccStatus:'pdfWorkingCopy',pcStatus:'pcWorking',actStatus:'actCopy'};
for(const [id,policy] of Object.entries(policyFields)){
  const status=$(id),help=el('div',null,'result');
  help.hidden=true;
  status.after(help);
  new MutationObserver(()=>{
    const msg=status.textContent;
    help.hidden=true;
    function suggest(text,caption,run){
      const button=el('button',caption,'pf-fix');
      button.type='button';
      button.onclick=run;
      help.replaceChildren(el('div',text),button);
      help.hidden=false;
    }
    if(/explicit conformance handling|non-certified working copy/i.test(msg)){
      suggest('PDF/X-Angaben oder XMP können durch die Änderung ungültig werden. Für eine unzertifizierte Kopie die Option bewusst aktivieren.','Option anzeigen',()=>reveal(policy));
    }else if(/Raster passt nicht|größer als die verfügbare Druckfläche|requested grid does not fit|no complete use fits|no .*fits on sheet/i.test(msg)){
      if($('imposeMode').value==='grid'&&!$('imposeMode').parentElement.hidden){
        suggest('Das feste Raster passt nicht auf den Bogen. Automatische Anordnung sucht eine passende Nutzenzahl.','Automatisch anordnen',()=>{
          choose('imposeMode','auto');choose('imposeRotation','auto');$('imposePlan').click();
        });
      }else suggest('Der Nutzen passt mit Abständen und Rändern nicht auf den Bogen.','Bogenformat ändern',()=>reveal('imposePreset'));
    }else if(/ICC.*(wählen|auswählen|importieren|fehlt)/i.test(msg)&&['iccStatus','pcStatus'].includes(id)){
      suggest('Quell- und Zielprofile mit dem Druckverfahren abgleichen.','ICC-Profile öffnen',()=>{
        $('iccDetails').open=true;reveal('iccDestination');
      });
    }else if(/(unsupported (page|document) feature|complex transparency|masked or external image|unsupported artwork|complex form)/i.test(msg)){
      suggest('Die PDF enthält Elemente, die dieser Schritt nicht sicher ändern kann. Eine vereinfachte Druck-PDF aus dem Layout exportieren.','Neue PDF prüfen',()=>$('file').click());
    }
  }).observe(status,{childList:true,characterData:true,subtree:true});
}
export {resultEntry};

$('pickPDF').onclick=()=>$('file').click();
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&tool&&!dock.inert&&!document.querySelector('dialog[open],.expanded')){
    const button=$('tools').querySelector('[data-tool="'+tool+'"]');
    openTool(null);button?.focus();
  }
});
