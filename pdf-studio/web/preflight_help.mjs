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
    case 'WHITE_OVERPRINT':
      return ['Weiß kann verschwinden. Alle unterstützten weißen Überdruckobjekte dieser Seite vor dem Aussparen vergleichen.','Weiß aussparen · Vorschau','white'];
    case 'HAIRLINE':
      return ['Alle unterstützten dünnen Prozessfarblinien dieser Seite auf 0,25 pt verstärken. Sonderfarben bleiben unverändert.','Linien verstärken · Vorschau','hair'];
    case 'EDGE_INTERRUPTED':
      return [f.interrupted+' von '+f.samples+' Randproben brechen ab. Prüfe, ob das Motiv bis in den Beschnitt reichen soll.','Rand ansehen','edge'];
    case 'EDGE_INCOMPLETE':
      return ['Offene Seiten '+f.remaining.slice(0,12).join(', ')+(f.remaining.length>12?' …':'')+'. Seiten im Beschnittwerkzeug einzeln prüfen.','Beschnitt öffnen','bleed'];
    case 'PARTIAL_CONTENT': {
      const names={image_resolution:'Bildauflösung',hairline:'Linienstärke',color:'Farbe',fonts:'Schrift',overprint:'Überdruck',transparency:'Transparenz',nominal_tac:'Farbauftrag'};
      return ['Nur teilweise geprüft · '+f.rules.map(r=>names[r]||r).join(', ')+'. Vor der Ausgabe separat kontrollieren.'];
    }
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
      if(f.family?.includes('ICCBased/RGB'))return ['Das Objekt hat ein eigenes RGB-Profil. Druckbedingung und Konvertierung im Layout oder RIP prüfen.','ICC-Profile ansehen','icc'];
      return ['RGB-Quelle und CMYK-Ziel passend zum Druckverfahren wählen. Der Plan betrifft unterstützte RGB-Objekte im gesamten Dokument.','CMYK-Konvertierung planen','rgb'];
    case 'IMAGE_TAC_HIGH':
      return ['Bis zu '+f.percent.toLocaleString('de-DE')+' % im Bild vor der Ausgabe. Separationen prüfen und bei Bedarf das Originalbild anpassen.','Farbplatten prüfen','objects'];
    case 'NOMINAL_TAC_HIGH': {
      const value=settings.tac_limit;
      if(value>=100&&value<=400)return ['CMY für Text und Vektoren auf dieser Seite reduzieren, K erhalten. Ziel '+value+' %. Farbwirkung in der Vorschau prüfen.','Farbauftrag begrenzen …','limit'];
      return ['Objektwerte und Überlagerungen prüfen. Den Grenzwert mit der Druckerei abstimmen.','Objekte prüfen','objects'];
    }
    case 'SPOT_COLOR':
      if(/(?:^|[:/])(cutcontour|stanz(?:e|linie)?|dieline|perfcutcontour)$/i.test(f.family||''))return ['Schneidekontur erkannt. Nur entfernen, wenn sie für diesen Auftrag entfallen soll.','Stanzlinien prüfen','cut'];
      return ['Prüfen, ob ein eigener Farbauszug gewünscht ist. Gleichartige Sonderfarben nur nach Abgleich zusammenführen.','Farbplatten prüfen','objects'];
    case 'FONT_NOT_EMBEDDED':
      return ['Schrift in der Layoutdatei aktivieren und beim PDF-Export einbetten. Bei Lizenzbeschränkungen eine geeignete Ersatzschrift wählen.'];
    case 'LOW_IMAGE_RESOLUTION':
      if(f.corners_pdf&&f.minimum_ppi>0&&f.ppi?.length===2){
        const scale=Math.floor(100*Math.min(...f.ppi)/f.minimum_ppi);
        if(scale>0&&scale<100)return ['Für '+f.minimum_ppi+' ppi das Bild auf höchstens '+scale+' % verkleinern, falls das Layout es erlaubt. Alternativ ein höher aufgelöstes Original einsetzen.','Bild im PDF markieren','image'];
      }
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
      return ['Transparenzen und Masken im Ausgabe-RIP prüfen. Nur reduzieren, wenn die Druckvorgabe dies verlangt.','Farbplatten prüfen','objects'];
    default:
      return f.rule==='geometry'
        ? ['Seitenrahmen mit dem Endformat vergleichen und bei Bedarf aus dem Layout neu exportieren.','Seitenrahmen ansehen','boxes']
        : ['Mit der Druckvorgabe abgleichen und nach einer Änderung erneut prüfen.'];
  }
}

export function groupFindings(findings){
  const groups=new Map();
  for(const finding of findings){
    const {severity,page,code,message,font,family,ppi,percent}=finding;
    const key=JSON.stringify([severity,page,code,message,font,family,ppi,percent]);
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

// Read only the fixed, single-disk ZIP layout produced by the local PDF service.
// Never extract paths or load an archive supplied via the file picker.
export async function resultEntry(blob,entry){
  const limit=entry==='Stapelbericht.json'?8*1024*1024:100*1024*1024;
  const fail=()=>{throw Error('Ausgabepaket konnte nicht gelesen werden. Bitte den ZIP-Download prüfen.');};
  if(blob.size<22||blob.size>200*1024*1024)fail();
  const footer=new DataView(await blob.slice(-22).arrayBuffer());
  if(footer.getUint32(0,true)!==0x06054b50||footer.getUint32(4,true)!==0||footer.getUint16(20,true)!==0)fail();
  const n=footer.getUint16(10,true),offset=footer.getUint32(16,true),length=footer.getUint32(12,true);
  if(n>100||length>131072||offset+length!==blob.size-22)fail();
  const dir=new DataView(await blob.slice(offset,offset+length).arrayBuffer());
  for(let i=0,pos=0;i<n;i++){
    if(pos+46>length||dir.getUint32(pos,true)!==0x02014b50)fail();
    const u16=k=>dir.getUint16(pos+k,true),u32=k=>dir.getUint32(pos+k,true);
    const end=pos+46+u16(28),next=end+u16(30)+u16(32);
    if(next>length)fail();
    const name=new TextDecoder().decode(new Uint8Array(dir.buffer,pos+46,u16(28)));
    if(typeof entry==='string'?name!==entry:!entry.test(name)){pos=next;continue;}
    const method=u16(10),size=u32(24),start=u32(42);
    if(u16(8)&1||size>limit||start+30>offset||![0,8].includes(method))fail();
    const local=new DataView(await blob.slice(start,start+30).arrayBuffer());
    if(local.getUint32(0,true)!==0x04034b50||local.getUint16(8,true)!==method)fail();
    const at=start+30+local.getUint16(26,true)+local.getUint16(28,true);
    if(at+u32(20)>offset)fail();
    let stream=blob.slice(at,at+u32(20)).stream();
    if(method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
    const reader=stream.getReader(),chunks=[];
    let total=0,crc=-1;
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.length;
      if(total>size){await reader.cancel();fail();}
      for(let j=0;j<value.length;j++)crc=(crc>>>8)^crcTable[(crc^value[j])&255];
      chunks.push(value);
    }
    if(total!==size||(~crc>>>0)!==u32(16))fail();
    return new Blob(chunks,{type:entry.endsWith('.pdf')?'application/pdf':'application/json'});
  }
  fail();
}
const crcTable=Uint32Array.from({length:256},(_,c)=>{
  for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;
  return c;
});

export function reviewText(before,after){
  if(!after.preflight)return 'Seitengeometrie erneut geprüft. Keine Farb- oder Schriftprüfung.';
  const pf=after.preflight;
  const count=p=>{
    const groups=operatorTasks(groupFindings(p.findings));
    return ['error','warning'].map(level=>groups.filter(g=>g.severity===level).length);
  };
  const [red,yellow]=count(pf);
  const old=before?.preflight;
  const comparable=old&&!old.report_truncated&&!pf.report_truncated&&old.profile===pf.profile&&JSON.stringify(old.settings)===JSON.stringify(pf.settings);
  const previous=comparable?count(old):[];
  const value=(i,n)=>comparable&&previous[i]!==n?previous[i]+' → '+n:n;
  return (pf.report_truncated?'Bericht unvollständig. ':'')+'Kritisch '+value(0,red)+' · Prüfen '+value(1,yellow);
}

// A task is one operator decision. Keep page-level findings for navigation,
// corrections and before/after counts.
export function operatorTasks(groups){
  const tasks=new Map();
  for(const finding of groups){
    const {severity,code,message,font,family,ppi}=finding;
    const key=JSON.stringify([severity,code,message,font,family,ppi]);
    if(!tasks.has(key))tasks.set(key,{severity,code,entries:[],count:0});
    const task=tasks.get(key);
    task.entries.push(finding);
    task.count+=finding.occurrences;
  }
  const priority=['TRIMBOX_MISSING','TRIMBOX_OUTSIDE_CROPBOX','TRIMBOX_OUTSIDE_BLEEDBOX','FORMAT_OUTSIDE_TOLERANCE','BLEEDBOX_MISSING','BLEED_BOX_TOO_SMALL'];
  const rank=t=>priority.includes(t.code)?priority.indexOf(t.code):priority.length;
  return [...tasks.values()].sort((a,b)=>lights[a.severity].rank-lights[b.severity].rank||rank(a)-rank(b));
}
export function taskTitle(f){
  const title={
    HAIRLINE:'Haarlinie unter 0,25 pt',
    WHITE_OVERPRINT:'Weiß steht auf Überdrucken',
    TRIMBOX_MISSING:'Endformat fehlt',
    BLEEDBOX_MISSING:'Beschnitt ist nicht definiert',
    BLEED_BOX_TOO_SMALL:'Beschnitt ist zu klein',
    FONT_NOT_EMBEDDED:'Schrift nicht eingebettet',
    RGB_COLOR:'RGB-Farben im Dokument',
    ICC_OUTPUT_INTENT_MISSING:'Ausgabeprofil fehlt',
    LOW_IMAGE_RESOLUTION:'Bildauflösung zu niedrig',
    SPOT_COLOR:'Sonderfarbe prüfen',
    NOMINAL_TAC_HIGH:'Farbauftrag zu hoch',
    PDFX_NOT_VERIFIED:'PDF/X noch ungeprüft',
    CONTENT_SCAN_INCOMPLETE:'Prüfung unvollständig',
    FORMAT_OUTSIDE_TOLERANCE:'Endformat weicht vom Auftrag ab'
  }[f.code]||f.message;
  const detail=f.font||f.ppi?.join(' × ')||f.family;
  return title+(detail?' · '+String(detail).replace(/^\//,'').replace(/^Separation:\//,'')+(f.ppi?' ppi':''):'');
}

const decimal=new Intl.NumberFormat('de-DE',{maximumFractionDigits:2});
const mm=v=>decimal.format(Math.abs(Number(v))<.005?0:v);
const dimensions=size=>size.map(mm).join(' × ')+' mm';
const compact=list=>list.slice(0,2).join(' · ')+(list.length>2?' +'+(list.length-2):'');
const inkNames={'ICCBased/RGB':'ICC · RGB','ICCBased/Lab':'ICC · Lab',DeviceRGB:'RGB',DeviceCMYK:'CMYK',DeviceGray:'Grau',unknown:'Unbekannt'};
function inkName(f){
  if(f.startsWith('Separation:'))return f.slice(11).replace(/^\//,'');
  if(f.startsWith('Indexed/'))return 'Indiziert · '+inkName(f.slice(8));
  return inkNames[f]||f.replace('ICCBased/','ICC · Kanäle ').replace('DeviceN:','DeviceN ');
}

export function documentFacts(report,page){
  const current=report.pages[page-1],boxes=current?.boxes,pf=report.preflight;
  const rows=[],details=[];
  const mixed=new Set(report.pages.map(p=>p.boxes?['TrimBox','MediaBox','BleedBox'].map(k=>p.boxes[k].source+dimensions(p.boxes[k].size_mm)).join('|'):'?')).size>1;
  const defined=k=>boxes?.[k]?.source==='defined';
  if(boxes){
    rows.push(['Endformat',defined('TrimBox')?dimensions(boxes.TrimBox.size_mm):'TrimBox fehlt',!defined('TrimBox')]);
    rows.push(['Medienformat',dimensions(boxes.MediaBox.size_mm)]);
    let margin='BleedBox fehlt';
    if(defined('BleedBox')&&!defined('TrimBox'))margin='Endformat fehlt';
    if(defined('BleedBox')&&defined('TrimBox')){
      const m=current.bleed_box_margins_mm_pdf_left_bottom_right_top;
      const order={0:[0,3,2,1],90:[1,0,3,2],180:[2,1,0,3],270:[3,2,1,0]}[current.rotation];
      const values=order.map(i=>mm(m[i]));
      margin=new Set(values).size===1?values[0]+' mm rundum':values.join(' / ')+' mm (L/O/R/U)';
    }
    rows.push(['Beschnitt',margin,!defined('BleedBox')||!defined('TrimBox')||pf?.findings.some(f=>f.page===page&&f.code==='BLEED_BOX_TOO_SMALL')||current.issues.some(i=>i.includes('OUTSIDE'))]);
    details.push(['Sichtbereich',dimensions(boxes.CropBox.size_mm)],['BleedBox',defined('BleedBox')?dimensions(boxes.BleedBox.size_mm):'Nicht definiert'],['Drehung',current.rotation+'°']);
  }else rows.push(['Format','Geometrie ungültig',true]);
  const pageRows=rows.splice(0);
  const header='Seite '+page+' von '+report.page_count+(mixed?' · Rahmen variieren':'');
  if(!pf)return {header,pageRows,rows,details,scope:'Nur Geometrie · PDF '+report.pdf_version};
  const colors=Object.keys(pf.colors),spots=colors.filter(f=>/^(Separation:|DeviceN:)/.test(f));
  const process=colors.filter(f=>!/^(Separation:|DeviceN:)/.test(f)).map(inkName);
  rows.push(['Farbräume',compact(process)|| (spots.length?'Nur Sonderfarben erkannt':'Keine erkannt')]);
  if(spots.length)rows.push(['Sonderfarben',compact(spots.map(inkName))]);
  if(colors.length)details.push(['Alle Farbräume',colors.map(inkName).join(' · ')]);
  const fonts=new Map();
  for(const entry of pf.fonts){
    const status=entry.embedding==='not_embedded'?2:entry.embedding==='embedded'?0:1;
    fonts.set(entry.name,Math.max(status,fonts.get(entry.name)||0));
  }
  const missing=[...fonts.values()].filter(i=>i===2).length;
  const unknown=[...fonts.values()].filter(i=>i===1).length;
  const fontSummary=[fonts.size+' erkannt'];
  if(missing)fontSummary.push(missing+' nicht eingebettet');
  if(unknown)fontSummary.push(unknown+' ungeklärt');
  if(fonts.size&&!missing&&!unknown)fontSummary.push('eingebettet');
  rows.push(['Schriften',fonts.size?fontSummary.join(' · '):'Keine erkannt',!!(missing||unknown)]);
  const names=[...fonts].sort((a,b)=>b[1]-a[1]);
  if(names.length)details.push(['Schriftnamen',names.map(([n,s])=>n.replace(/^\//,'')+' · '+['eingebettet','ungeklärt','nicht eingebettet'][s]).join('\n')]);
  if(pf.sampled_pages?.length)rows.push(['Randproben',pf.sampled_pages.includes(page)?'Auf dieser Seite geprüft':'Diese Seite ohne Stichprobe']);
  const min=pf.images.reduce((v,i)=>Math.min(v,...i.ppi),Infinity);
  rows.push(['Bilder',pf.images.length?pf.images.length+' · min. '+mm(min)+' ppi':'Keine erkannt',pf.findings.some(f=>f.code==='LOW_IMAGE_RESOLUTION')]);
  const profiles=pf.output_intents.filter(i=>i.icc_present).map(i=>(i.icc?.description||i.identifier||'ICC-Profil')+(i.icc_status==='parsed'?'':' (ungeprüft)'));
  rows.push(['Ausgabeprofil',compact(profiles)||'Fehlt',!profiles.length]);
  if(profiles.length>2)details.push(['Ausgabeprofile',profiles.join('\n')]);
  details.push(['PDF/X',pf.pdfx_declared?String(pf.pdfx_declared)+' · ungeprüft':'Keine Deklaration erkannt']);
  if(pf.findings.some(f=>f.code==='OVERPRINT_ENABLED'))details.push(['Überdrucken','Erkannt']);
  if(pf.findings.some(f=>f.rule==='transparency'))details.push(['Transparenz','Erkannt']);
  return {header,pageRows,rows,details,scope:'Dokument · PDF '+String(report.pdf_version).replace(/^%PDF-/,'')+(pf.report_truncated?' · Bericht gekürzt':' · Teilprüfung')};
}

export function bleedSizes(a){
  function size(box){
    const [l,b,r,t]=box.map(Number),factor=Number(a.user_unit)*25.4/72;
    const pair=[(r-l)*factor,(t-b)*factor];
    return dimensions(a.rotation%180?pair.reverse():pair);
  }
  return [['Endformat',size(a.trim_pdf)+' · unverändert'],['Medienformat',size(a.old_media_pdf)+' → '+size(a.new_media_pdf)],['BleedBox',size(a.new_bleed_pdf)],['Sichtbereich',size(a.new_crop_pdf)]];
}
