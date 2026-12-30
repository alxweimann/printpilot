import {bleedSizes} from './preflight_help.mjs';
import {normalizedPoint} from './overlay.mjs';
import {reviewCopy,currentPDF} from './app.js';
const $=id=>document.getElementById(id);
const fields=['bleedL','bleedT','bleedR','bleedB'];let draft=null,busy=false,previewURL=null,overrides={},sourceID=null,sourceFile=null;
const fmt=v=>Number(v).toLocaleString('de-DE',{maximumFractionDigits:2});
function el(tag,text,cls){const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;}
function status(message,error=false){$('bleedStatus').textContent=message;$('bleedStatus').classList.toggle('error',error);}
const methods={
  mirror:'Gespiegelte Randbereiche. Motiv und Text an den Kanten prüfen.',
  stretch:'Die äußersten 0,1 mm werden nach außen gestreckt. Nur außerhalb des geschützten Bereichs.',
  background:'Erste deckende, einfarbige Rechteckfläche als Hintergrund außerhalb der TrimBox fortsetzen. Randmotive prüfen.',
  marks:'Nur vollständige Sätze aus acht gleichartigen Schnittlinien außerhalb des geschützten Bereichs. Seitenrahmen bleiben erhalten.',
  box_only:'Nur die BleedBox definieren. Erzeugt kein Motiv.'
};
function controls(){const {report,file}=currentPDF(),custom=$('bleedPages').value==='custom';$('bleedOverrides').hidden=!custom;$('bleedSetPage').disabled=busy||!report;$('bleedPlan').disabled=busy||!file||!report||(custom&&!Object.keys(overrides).length);$('edgeInspect').disabled=$('bleedPlan').disabled;
$('bleedCompareNow').disabled=$('bleedPlan').disabled;
$('edgeSafety').disabled=busy;
$('edgeMethod').textContent=methods[$('bleedMode').value];
$('bleedPreview').disabled=busy||!draft?.plan.actions.length;$('bleedApply').disabled=busy||!draft?.plan.actions.length||!$('bleedApprove').checked;for(const id of [...fields,'bleedMode','bleedPages','bleedWorkingCopy'])$(id).disabled=busy;}
function clearPreview(){if(previewURL){URL.revokeObjectURL(previewURL);previewURL=null;}$('bleedPreviewImage').removeAttribute('src');$('bleedPreviewOpen').removeAttribute('href');$('bleedPreviewWrap').hidden=true;}
function clearDraft(){clearCheck();draft=null;clearPreview();$('bleedPlanSummary').replaceChildren();$('bleedApprove').checked=false;$('bleedApprovalLabel').hidden=true;controls();}
function readMargins(){return fields.map(id=>{const input=$(id);if(!input.checkValidity())throw Error('Beschnittwerte zwischen 0 und 30 mm eingeben.');return String(Number(input.value));});}
function drawOverrides(){const target=$('bleedOverrideList');target.replaceChildren();for(const [page,margins] of Object.entries(overrides)){const line=el('div');line.append(el('span',`Seite ${page}: ${margins.map(fmt).join(' / ')} mm `));const remove=el('button','Entfernen');remove.type='button';remove.disabled=busy;remove.addEventListener('click',()=>{delete overrides[page];clearDraft();drawOverrides();});line.append(remove);target.append(line);}if(!Object.keys(overrides).length)target.textContent='Noch keine Seiten ausgewählt. Werte L/O/R/U je gewünschter Seite übernehmen.';controls();}
$('bleedSetPage').addEventListener('click',()=>{try{const key=String(currentPDF().page);if(!(key in overrides)&&Object.keys(overrides).length>=70)throw Error('Maximal 70 individuelle Seitenwerte pro Browser-Auftrag.');overrides[key]=readMargins();clearDraft();drawOverrides();status('Seitenwerte übernommen.');}catch(e){status(e.message,true);}});
for(const id of [...fields,'bleedMode','bleedPages','bleedWorkingCopy'])$(id).addEventListener('change',clearDraft);
$('bleedApprove').addEventListener('change',controls);$('bleedDetails').addEventListener('toggle',controls);
document.addEventListener('pdf-report-changed',()=>{const {file,report}=currentPDF(),id=report?.source_sha256;if(id!==sourceID||file!==sourceFile){sourceID=id;sourceFile=file;overrides={};clearDraft();drawOverrides();}else if($('bleedPages').value==='current')clearDraft();controls();});
async function post(path,options,file){const params=new URLSearchParams({request:JSON.stringify(options)});const response=await fetch(path+'?'+params,{method:'POST',headers:{'Content-Type':'application/pdf'},body:file});if(!response.ok){const error=await response.json();if(error.error?.includes('unsupported document feature: /Outlines'))throw Error('Diese PDF enthält eine Lesezeichenstruktur. Beschnitt bitte in der Layoutdatei ergänzen und neu exportieren. Das Original bleibt unverändert.');
throw Error(error.error||'Beschnittverarbeitung fehlgeschlagen.');}return response;}
$('bleedPlan').addEventListener('click',runPlan);
async function runPlan(){clearDraft();const {file,report,page}=currentPDF();if(!file||!report)return;let margins;try{margins=readMargins();}catch(e){status(e.message,true);return;}const options={mode:$('bleedMode').value,source:report.source_sha256,margins,metadata_policy:$('bleedWorkingCopy').checked?'working_copy':'preserve'};if($('bleedPages').value==='current')options.pages=[page];if($('bleedPages').value==='custom'){options.pages=Object.keys(overrides).map(Number);options.per_page={...overrides};}busy=true;controls();drawOverrides();status('Beschnittplan wird erstellt …');try{const response=await post('/api/bleed-plan',options,file),data=await response.json();if(currentPDF().file!==file||currentPDF().report?.source_sha256!==options.source)return;draft={file,options,plan:data.plan,token:data.token};const target=$('bleedPlanSummary');target.append(el('p',`${data.plan.actions.length} Seiten zur Änderung · ${data.plan.skipped.length} übersprungen`));const meta=data.plan.metadata_changes;if(meta.remove_xmp||meta.remove_info_keys.length)target.append(el('div',`Nicht zertifizierte Arbeitskopie: ${meta.remove_xmp?'XMP-Katalogverweis entfernen; ':''}${meta.remove_info_keys.join(', ')}`,'result error'));for(const action of data.plan.actions){target.append(el('div',`Seite ${action.page} · ${action.requested_mm_display_ltrb.map(fmt).join(' / ')} mm · ${action.mark_strokes.length?'8 Schnittlinien entfernen':action.synthetic_bleed?$('bleedMode').selectedOptions[0].textContent:'nur Box'}`,'proposal'));}for(const skipped of data.plan.skipped)target.append(el('div',`Seite ${skipped.page}: ${skipped.reason}`,'result'));$('bleedApprovalLabel').hidden=!data.plan.actions.length;status(data.plan.actions.length?'Plan erstellt. Beschnittwirkung in der Vorschau prüfen.':'Keine geeigneten Seiten für diese Aktion.');}catch(e){status(e.message,true);}finally{busy=false;controls();drawOverrides();}}
$('bleedPreview').addEventListener('click',runPreview);
async function runPreview(){const d=draft;if(!d||!d.plan.actions.length)return;clearPreview();busy=true;controls();drawOverrides();const page=d.plan.actions.find(a=>a.page===currentPDF().page)?.page||d.plan.actions[0].page;status('Temporäre Vorher-Nachher-Vorschau wird erzeugt …');try{const response=await post('/api/bleed-preview',{...d.options,token:d.token,preview_page:page},d.file),blob=await response.blob();if(draft!==d||currentPDF().file!==d.file)return;previewURL=URL.createObjectURL(blob);$('bleedPreviewImage').src=previewURL;$('bleedPreviewOpen').href=previewURL;$('bleedPreviewCaption').textContent=`Seite ${page}: links Original, rechts Vorschlag · gleiche Rasterauflösung.`;const action=d.plan.actions.find(a=>a.page===page);
 $('bleedSizes').replaceChildren();
 if(!action.mark_strokes.length){
   for(const [label,value] of bleedSizes(action))$('bleedSizes').append(el('dt',label),el('dd',value));
 }
 $('bleedPreviewWrap').hidden=false;status('Vorschau bereit. Keine Ausgabedatei gespeichert.');}catch(e){status(e.message,true);}finally{busy=false;controls();drawOverrides();}}
$('bleedApply').addEventListener('click',async()=>{const d=draft;if(!d||!$('bleedApprove').checked||currentPDF().file!==d.file)return;busy=true;controls();drawOverrides();status('Beschnitt wird erzeugt und nachgeprüft …');try{const response=await post('/api/bleed-apply',{...d.options,token:d.token,approve:true},d.file),blob=await response.blob();if(currentPDF().file!==d.file)return;const url=URL.createObjectURL(blob),link=el('a');link.href=url;link.download=d.file.name.replace(/\.pdf$/i,'')+'-beschnitt.zip';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);clearDraft();await reviewCopy(d.file,blob,'Beschnitt bearbeitet');}catch(e){status(e.message,true);}finally{busy=false;controls();drawOverrides();}});

let checkedPages=[];
function clearCheck(){
  checkedPages=[];
  $('edgeResults').replaceChildren();
  $('edgeOverlay')?.remove();
}
function drawRisks(){
  $('edgeOverlay')?.remove();
  const {report,page}=currentPDF();
  const result=checkedPages.find(p=>p.page===page);
  if(!$('bleedDetails').open||!result?.warnings?.length||!report)return;
  const layer=el('div');layer.id='edgeOverlay';
  const geometry=report.pages[page-1], media=geometry.boxes.MediaBox.coordinates_pdf.map(Number);
  for(const w of result.warnings){
    const [x,y,u,v]=w.box_pdf;
    const a=normalizedPoint(x,y,media,geometry.rotation),b=normalizedPoint(u,v,media,geometry.rotation);
    const frame=el('div');
    Object.assign(frame.style,{left:Math.min(a[0],b[0])*100+'%',top:Math.min(a[1],b[1])*100+'%',
      width:Math.abs(a[0]-b[0])*100+'%',height:Math.abs(a[1]-b[1])*100+'%'});
    layer.append(frame);
  }
  $('paper').append(layer);
}
$('edgeSafety').oninput=clearCheck;
$('bleedDetails').addEventListener('toggle',drawRisks);
document.addEventListener('pdf-report-changed',drawRisks);

$('edgeInspect').onclick=async()=>{
  const {file,report,page}=currentPDF();
  if(!file||!report||!$('edgeSafety').reportValidity())return;
  const target=$('edgeResults');
  clearCheck();
  try{
    const options={source:report.source_sha256,mode:'inspect_edges',safety:Number($('edgeSafety').value),margins:readMargins()};
    if($('bleedPages').value==='current')options.pages=[page];
    if($('bleedPages').value==='custom'){
      options.pages=Object.keys(overrides).map(Number);
      options.per_page={...overrides};
    }
    busy=true;controls();drawOverrides();status('Randmotiv wird geprüft …');
    const data=await (await post('/api/bleed-plan',options,file)).json();
    if(currentPDF().file!==file||currentPDF().page!==page)return;
    checkedPages=data.pages;drawRisks();
    for(const result of data.pages){
      const card=el('details',null,'proposal');
      const issues=Object.entries(result.edges||{}).filter(([,v])=>v.missing||v.interrupted);
      const label=result.error||[issues.length+' auffällige Kanten',result.warning_count+' Abstandsrisiken',result.marks&&'8 Schnittmarken',result.background&&'Hintergrund erkannt'].filter(Boolean).join(' · ');
      card.append(el('summary','Seite '+result.page+' · '+label));
      card.open=result.page===page;
      if(!result.error){
        if(!result.declared)card.append(el('p','Keine explizite BleedBox.'));
        for(const [side,v] of Object.entries(result.edges)){
          const msg=side+' · '+fmt(v.declared)+' von '+fmt(v.requested)+' mm deklariert · '+(v.ink_samples?v.interrupted+' von '+v.ink_samples+' Motivproben unterbrochen':'kein Randmotiv erfasst');
          card.append(el('p',msg,v.missing||v.interrupted?'error':'muted'));
        }
        for(const w of result.warnings)card.append(el('div',w.kind+' · '+w.side+' · '+fmt(w.mm)+' mm'));
        if(result.warning_count>result.warnings.length)card.append(el('p','Nur die ersten 50 Treffer angezeigt.'));
      }
      target.append(card);
    }
    status('Orange markiert Abstandsrisiken in der Seitenvorschau. Negative Abstände bedeuten, dass ein Objekt über das Endformat ragt.');
  }catch(e){status(e.message,true);}
  finally{busy=false;controls();drawOverrides();}
};
controls();

// A report shortcut can prepare a preview, never approve or write a file.
function setPageBleed(mm){
  if(busy||!currentPDF().report)return false;
  clearDraft();
  $('bleedMode').value='mirror';
  $('bleedPages').value='current';
  $('bleedWorkingCopy').checked=false;
  for(const id of fields)$(id).value=mm>0&&mm<=30?mm:'';
  controls();
  return true;
}
document.addEventListener('direct-bleed',({detail})=>setPageBleed(detail));
document.addEventListener('preflight-bleed-preview',({detail})=>{
  if(setPageBleed(detail))compareBleed();
});
$('bleedCompareNow').onclick=compareBleed;
async function compareBleed(){
  if(busy)return;
  const original=currentPDF();
  const unchanged=()=>currentPDF().report===original.report&&currentPDF().page===original.page;
  await runPlan();
  if(!unchanged())return;
  if(draft?.plan.actions.length)await runPreview();
  if(unchanged()&&$('bleedDetails').getClientRects().length){
    $($('bleedPreviewWrap').hidden?'bleedStatus':'bleedPreviewWrap').scrollIntoView({block:'center'});
  }
}
