// The scanner has already applied the selected profile and its rule overrides.
export const lights = {
  error: {label:'Kritisch',rank:0},
  warning: {label:'Prüfen',rank:1},
  info: {label:'Hinweis',rank:2}
};

export function remedy(f,report){
  const settings=report.preflight.settings;
  const page=report.pages[f.page-1];
  const formatSuggested=report.correction_plan?.actions.some(a=>a.page===f.page);
  switch(f.code){
    case 'BLEED_BOX_TOO_SMALL':
    case 'BLEEDBOX_MISSING': {
      if(page?.boxes?.TrimBox?.source!=='defined')return ['Zuerst das Endformat festlegen, dann Beschnitt hinzufügen.','TrimBox definieren','define'];
      const mm=settings.bleed_mm;
      if(!(mm>0&&mm<=30))return ['Beschnittvorgabe und Motiv am Rand kontrollieren.','Beschnitt einstellen','bleed'];
      return ['Vorgabe '+mm.toLocaleString('de-DE')+' mm. Randmotiv prüfen. Der Vorschlag spiegelt die Ränder nur auf dieser Seite.','Vorher / Nachher ansehen','mirror'];
    }
    case 'ICC_OUTPUT_INTENT_MISSING':
      return ['Druckbedingung klären. Nur das tatsächlich passende CMYK-Profil zuweisen. Die Farbwerte bleiben gleich.','Output Intent zuweisen …','intent'];
    case 'RGB_COLOR':
      return ['RGB-Quelle und CMYK-Ziel passend zum Druckverfahren wählen. Der Plan betrifft unterstützte RGB-Objekte im gesamten Dokument.','CMYK-Konvertierung planen','rgb'];
    case 'NOMINAL_TAC_HIGH': {
      const value=settings.tac_limit;
      if(value>=100&&value<=400)return ['CMY für Text und Vektoren auf dieser Seite reduzieren, K erhalten. Ziel '+value+' %. Farbwirkung in der Vorschau prüfen.','Farbauftrag begrenzen …','limit'];
      return ['Objektwerte und Überlagerungen prüfen. Den Grenzwert mit der Druckerei abstimmen.','Objekte prüfen','objects'];
    }
    case 'SPOT_COLOR':
      return ['Prüfen, ob ein eigener Farbauszug gewünscht ist. Gleichartige Sonderfarben nur nach Abgleich zusammenführen.','Farbplatten prüfen','objects'];
    case 'FONT_NOT_EMBEDDED':
      return ['Schrift in der Layoutdatei aktivieren und beim PDF-Export einbetten. Bei Lizenzbeschränkungen eine geeignete Ersatzschrift wählen.'];
    case 'LOW_IMAGE_RESOLUTION':
      return ['Höher aufgelöstes Original einsetzen oder das Bild kleiner platzieren. Hochrechnen erzeugt keine neuen Bilddetails.'];
    case 'TRIMBOX_MISSING':
    case 'TRIMBOX_OUTSIDE_BLEEDBOX':
    case 'TRIMBOX_OUTSIDE_CROPBOX':
      return ['Sichtbereich übernehmen oder Endformat in Millimetern festlegen.','TrimBox definieren','define'];
    case 'FORMAT_OUTSIDE_TOLERANCE':
      return formatSuggested
        ? ['Endformat und Motiv vergleichen. Der Plan passt die TrimBox aller geeigneten Seiten an und skaliert das Motiv nicht.','Formatkorrektur planen','trim']
        : ['Sollformat und Toleranz mit dem Auftrag abgleichen. Bei Abweichungen das Endformat im Layout korrigieren.','Zielformat prüfen','target'];
    case 'PDFX_NOT_VERIFIED':
      return ['Wenn PDF/X gefordert ist, die Datei zusätzlich mit einem vollständigen PDF/X-Prüfprofil validieren.'];
    case 'ICC_OUTPUT_INTENT_UNVERIFIED':
    case 'ICC_3_COMPONENT':
      return ['Das eingebettete Profil und die vorgesehene Druckbedingung vor einer Konvertierung abgleichen.','ICC-Profile ansehen','icc'];
    case 'CONTENT_SCAN_INCOMPLETE':
      return ['Die Analyse ist unvollständig. PDF neu exportieren oder mit einem weiteren Preflight-Werkzeug prüfen.'];
    case 'OVERPRINT_ENABLED':
      return ['In der Separationsvorschau kontrollieren, ob überdruckende Objekte wie vorgesehen sichtbar bleiben.','Farbplatten prüfen','objects'];
    case 'GRAPHICS_TRANSPARENCY':
    case 'TRANSPARENCY_GROUP':
    case 'IMAGE_MASK':
      return ['Transparenzen und Masken im Ausgabe-RIP prüfen. Nur reduzieren, wenn die Druckvorgabe dies verlangt.'];
    default:
      return f.rule==='geometry'
        ? ['Seitenrahmen mit dem Endformat vergleichen und bei Bedarf aus dem Layout neu exportieren.','Seitenrahmen ansehen','boxes']
        : ['Mit der Druckvorgabe abgleichen und nach einer Änderung erneut prüfen.'];
  }
}

export function groupFindings(findings){
  const groups=new Map();
  for(const finding of findings){
    const {severity,page,code,message,font,family,ppi}=finding;
    const key=JSON.stringify([severity,page,code,message,font,family,ppi]);
    if(groups.has(key))groups.get(key).occurrences++;
    else groups.set(key,{...finding,occurrences:1});
  }
  const sorted=[...groups.values()].sort((a,b)=>lights[a.severity].rank-lights[b.severity].rank);
  return sorted;
}

// Resolve only the source pages actually used by the selected imposition.
export function sheetSources(report,o){
  const used=new Map();
  function add(n,bleed=o.bleed_mm){
    if(n==null)return;
    const p=report.pages[n-1];
    if(!p?.boxes)throw Error('Bitte die Quellseite '+n+' und ihre Seitenrahmen prüfen.');
    used.set(n,Math.max(used.get(n)||0,Number(bleed)));
  }
  if(o.jobs||o.slots){
    for(const j of o.jobs||o.slots){
      add(j.page,j.bleed_mm);
      if(o.duplex)add(j.back_page,j.bleed_mm);
    }
  }else if(o.start_page!=null){
    if(o.end_page<o.start_page||o.end_page>report.pages.length)throw Error('Bitte den Seitenbereich prüfen.');
    for(let n=o.start_page;n<=o.end_page;n++)add(n);
    for(const n of o.cover_pages||o.cover?.pages||[])add(n,o.cover_bleed_mm??o.cover?.bleed_mm);
  }else{add(o.page);add(o.back_page);}
  const missing=[],short=[];
  for(const [n,mm] of used){
    const p=report.pages[n-1],boxes=p.boxes;
    const absent=boxes.TrimBox.source!=='defined';
    if(absent)missing.push(p);
    if(mm>0&&(absent||boxes.BleedBox.source!=='defined'||
      p.bleed_box_margins_mm_pdf_left_bottom_right_top.some(m=>Number(m)+0.00001<mm)))short.push(n);
  }
  return {missing,short};
}

export function withoutBleed(options){
  const o=structuredClone(options);
  o.bleed_mm='0';
  if(o.cover)o.cover.bleed_mm='0';
  if(o.cover_pages)o.cover_bleed_mm='0';
  for(const j of o.jobs||[])j.bleed_mm='0';
  return o;
}

// Keep the original in the inspector. Only the imposition plan, preview and
// export use the same validated temporary copy from the local 7.7 service.
export async function sheetCopy(file,report,missing,size,send){
  let source=report.source_sha256;
  const pages=missing.length===report.pages.length?[0]:missing.map(p=>p.page);
  for(const page of pages){
    const options={operation:'define_trim',page};
    if(size)options.size_mm=size;
    const params=new URLSearchParams({source,options:JSON.stringify(options)});
    const {token}=await (await send('edit-plan',params,file)).json();
    params.set('token',token);
    params.set('approve','1');
    params.set('copy','1');
    file=await (await send('edit',params,file)).blob();
    if(file.type!=='application/pdf')throw Error('Für die Endformatkorrektur bitte Dienst 7.7 starten.');
    const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    source=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }
  return {file,source};
}
