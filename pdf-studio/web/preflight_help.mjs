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
