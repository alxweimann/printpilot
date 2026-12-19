import {materialModelScript} from './material-model.js';

export function materialHtml(demo=false){
 return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Materiallager · PrintPilot Mini 2.1</title>
<style>
:root{color-scheme:dark;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;background:#0c111b;color:#f3f6fa;--muted:#a5b4c3;--line:#ffffff13;--blue:#abd6f0;--mint:#b6e4ce;--peach:#f8ccad;--rose:#efb9c9;--lav:#cec5f0}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 91% -10%,#1d334a 0,transparent 58%),#0c111b;min-height:100vh}a{color:inherit;text-decoration:none}button,input,select,textarea{font:inherit}button{cursor:pointer}button:disabled{opacity:.45;cursor:default}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid #abd6f0;outline-offset:3px}
.layout{display:grid;grid-template-columns:184px minmax(0,1fr);min-height:100vh}.sidebar{background:#0b1521;border-right:1px solid var(--line);padding:22px 13px}.brand{font-size:19px;font-weight:800;letter-spacing:-.7px;margin:0 6px 25px}.brand small{font-size:10px;font-weight:600;display:block;color:#80a8ba;letter-spacing:.11em}.nav{display:block;color:#aabfce;padding:11px 12px;border-radius:6px;margin:5px 0;font-weight:600}.nav.active{background:#213347;color:#eaf5ff;box-shadow:inset 3px 0 #7bbbe6}.nav:hover{background:#182738}
main{width:100%;max-width:1600px;margin:auto;padding:29px 30px 45px;align-self:start;min-width:0}.topbar{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:19px;background:linear-gradient(115deg,#313c4eaa,#111a2988);border:1px solid var(--line);border-radius:11px;padding:17px 19px;box-shadow:0 10px 24px #0002}h1{font-size:25px;letter-spacing:-.7px;margin:0;font-weight:750}h2{font-size:18px;margin:0;letter-spacing:-.3px}h3{font-size:15px;margin:0}.sub{color:var(--muted);font-size:12px;margin:4px 0 0}.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:38px;border:1px solid #d5e8ff20;border-radius:7px;background:#283747;color:#dae7f3;padding:8px 13px;font-weight:650;white-space:nowrap}.btn:hover:not(:disabled){background:#3a4b60}.primary{background:linear-gradient(180deg,#b9def3,#88badb);color:#152d40;border-color:#cfe9fb;box-shadow:inset 0 1px 0 #f0f9ff88}.primary:hover:not(:disabled){background:#c9e6f7}.back{display:none}.banner{padding:10px 13px;border:1px solid #a3cae522;border-radius:7px;background:#2c3f5277;color:#c3d6e5;font-size:12px;margin-bottom:18px}
.stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:20px}.stat{background:linear-gradient(155deg,#253043,#182231);border:1px solid var(--line);border-radius:10px;padding:17px 18px;box-shadow:inset 0 1px 0 #ffffff09}.stat span{color:var(--muted);font-size:12px;display:block}.stat strong{font-size:28px;display:block;letter-spacing:-.6px;line-height:1.3;margin-top:3px;font-variant-numeric:tabular-nums}.stat.alert strong{color:var(--peach)}.stat.zero strong{color:var(--rose)}
.panel{background:linear-gradient(145deg,#222832,#1a222e);border:1px solid var(--line);border-radius:11px;overflow:hidden;box-shadow:0 5px 20px #0002}.filters{display:flex;align-items:center;gap:9px;flex-wrap:wrap;padding:16px;border-bottom:1px solid var(--line)}.filters input{flex:1;min-width:175px}.filters select{max-width:100%}input,select,textarea{background:#101a28;color:#f2f6fa;border:1px solid #ffffff24;border-radius:7px;min-height:39px;padding:9px 11px;min-width:0}input::placeholder,textarea::placeholder{color:#8e9dad}.table-head,.item{display:grid;grid-template-columns:minmax(180px,2fr) minmax(120px,1.05fr) minmax(100px,.9fr) minmax(110px,.9fr) minmax(105px,.9fr) 24px;align-items:center;gap:15px;padding:13px 17px;text-align:left}.table-head{font-size:11px;font-weight:650;color:#9eafbf;border-bottom:1px solid var(--line)}.item{width:100%;border:0;border-bottom:1px solid var(--line);background:transparent;color:inherit;min-height:78px}.item:last-child{border-bottom:0}.item:hover,.item:focus-visible{background:#ffffff09}.item>*{min-width:0;overflow-wrap:anywhere}.item-title{display:flex;gap:12px;align-items:center}.swatch{flex:0 0 5px;height:40px;border-radius:3px;background:var(--accent)}.name{display:block;font-weight:720;font-size:14px}.sku{display:block;color:var(--muted);font-size:11px;margin-top:4px}.category{color:var(--accent);font-weight:650;font-size:12px}.location{display:block;color:#aab7c5;font-size:11px;margin-top:4px}.amount{font-weight:720;font-variant-numeric:tabular-nums}.minimum{color:#b4c2cf}.badge{display:inline-flex;align-items:center;padding:5px 9px;border-radius:5px;font-weight:700;font-size:11px;white-space:normal;background:#b6e4ce22;color:var(--mint)}.badge.low{background:#f8ccad22;color:var(--peach)}.badge.empty{background:#efb9c922;color:var(--rose)}.chevron{color:#9eafbf;font-size:21px;text-align:center}.empty-state{padding:36px 17px;text-align:center;color:var(--muted)}.result{padding:11px 3px;color:var(--muted);font-size:12px}.mobile-label{display:none}
dialog{background:linear-gradient(145deg,#243244,#182230);color:#f3f6fa;border:1px solid #ffffff25;border-radius:12px;width:min(670px,calc(100% - 24px));max-height:90dvh;padding:23px;overflow:auto;box-shadow:0 18px 80px #0008}dialog::backdrop{background:#050a12b8;backdrop-filter:blur(4px)}.dialog-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:18px}.close{font-size:20px;line-height:1;min-width:37px}.form-grid{display:grid;grid-template-columns:1fr 1fr;gap:13px}.field{display:flex;flex-direction:column;gap:5px;min-width:0;color:#c5d3df;font-weight:600;font-size:12px}.field input,.field select,.field textarea{font-size:14px;width:100%;font-weight:400}.wide{grid-column:1/-1}.footer{display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap;margin-top:18px}.error{color:#ffc7cd;font-size:12px;min-height:18px;margin:8px 0 0}.success{color:var(--mint)}.detail-summary{display:grid;grid-template-columns:1fr 1fr 1fr;gap:9px;margin:12px 0 20px}.detail-summary .stat{padding:12px}.detail-summary .stat strong{font-size:20px;overflow-wrap:anywhere}.detail-summary .stat span{font-size:11px}.section-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px 0}.booking{background:#101a2888;border:1px solid var(--line);border-radius:9px;padding:13px;margin:12px 0 20px}.history{display:grid;gap:7px}.movement{display:grid;grid-template-columns: minmax(90px,1fr) minmax(100px,1fr) minmax(110px,1fr);align-items:start;gap:10px;background:#101a2866;padding:11px;border-radius:7px;border:1px solid var(--line)}.movement strong{font-variant-numeric:tabular-nums}.movement small{display:block;color:var(--muted);margin-top:3px}.movement .in{color:var(--mint)}.movement .out{color:var(--rose)}.movement-note{grid-column:1/-1;color:#cbd6e0;overflow-wrap:anywhere;font-size:12px}.hidden,[hidden]{display:none!important}
@media(max-width:1050px){.layout{grid-template-columns:148px minmax(0,1fr)}main{padding:21px 17px}.sidebar{padding:20px 8px}.table-head,.item{gap:9px;padding:12px;grid-template-columns:minmax(140px,1.7fr) minmax(90px,1fr) minmax(80px,.8fr) minmax(80px,.8fr) minmax(82px,.85fr) 15px}}
@media(max-width:760px){.layout{display:block}.sidebar{display:none}.back{display:inline-flex}.topbar{padding:13px}.table-head{display:none}.item{grid-template-columns:1fr 1fr minmax(80px,.7fr);gap:10px 12px;padding:13px;min-height:0}.item-title{grid-column:1/3}.item .catcell{grid-column:1/3;grid-row:2}.item .stockcell{grid-column:1;grid-row:3}.item .mincell{grid-column:2;grid-row:3}.item .statecell{grid-column:3;grid-row:1/3;justify-self:end}.chevron{grid-column:3;grid-row:3;justify-self:end}.mobile-label{display:block;font-size:10px;color:var(--muted);font-weight:500}.stat{padding:12px}.stat strong{font-size:24px}.stat span{font-size:11px}.filters{padding:12px}.filters input{flex-basis:100%}.filters select{flex:1;min-width:0}.filters button{padding:8px 9px}}
@media(max-width:430px){main{padding:13px 10px 30px}h1{font-size:23px}.stats{gap:6px}.stat{padding:10px}.stat strong{font-size:21px}.stat span{font-size:10px}.form-grid{grid-template-columns:1fr}.wide{grid-column:auto}dialog{padding:16px}.detail-summary{gap:5px}.detail-summary .stat{padding:9px}.detail-summary .stat strong{font-size:16px}.movement{grid-template-columns:1fr 1fr}.movement .when{grid-column:1/-1}.btn{min-height:42px}.statecell .badge{font-size:10px}.topbar{gap:10px}.name{font-size:13px}}
.spec-line{color:var(--muted);font-size:11px;display:block;margin-top:3px;overflow-wrap:anywhere}.shortfall{color:var(--peach);font-size:10px;font-weight:650;display:block;margin-top:4px;line-height:1.3}.material-specs{border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin:0 0 16px;font-size:12px;color:#c5d3df;overflow-wrap:anywhere}.material-specs p{margin:4px 0;white-space:pre-wrap}.material-specs strong{color:#eaf4fb}.inventory-preview{color:var(--peach);font-size:12px;font-weight:650;margin:10px 0 0}.movement.inventory{border-color:#f8ccad44}.movement.inventory small:first-of-type{color:var(--peach)}.nav{font-size:12px;white-space:nowrap}.field textarea{resize:vertical;min-height:62px}
</style></head>
<body><div class="layout"><aside class="sidebar"><div class="brand">PRINTPILOT<small>MINI 2.1</small></div><a class="nav" href="/preview-21">▦ &nbsp; Produktionsplan</a><a class="nav active" aria-current="page" href="/materials">▣ &nbsp; Materiallager</a><a class="nav" href="/purchases">▤ &nbsp; Bestellwesen</a><a class="nav" href="/messenger">◉ &nbsp; Messenger</a></aside><main>
<header class="topbar"><div><a class="back sub" href="/preview-21">‹ Produktionsplanung</a><h1>Materiallager</h1><p class="sub">Artikelstammdaten &amp; Warenbewegungen</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn back" href="/purchases">Bestellwesen</a><button id="new" class="btn primary" hidden>＋ Artikel anlegen</button></div></header>
<div id="banner" class="banner">${demo?'ÖFFENTLICHE DESIGNVORSCHAU · Erfundenes Musterlager. Änderungen sind nur temporär auf dieser Seite.':'2.1-Testumgebung · Bestände werden ausschließlich über Warenbewegungen geändert.'}</div>
<section class="stats" aria-label="Bestandsübersicht"><div class="stat"><span>Artikel gesamt</span><strong id="total">–</strong></div><div class="stat alert"><span>Mindestbestand erreicht</span><strong id="low">–</strong></div><div class="stat zero"><span>Ohne Bestand</span><strong id="zero">–</strong></div></section>
<section class="panel" aria-label="Materialartikel"><div class="filters"><input id="search" type="search" aria-label="Artikel suchen" placeholder="Artikel, Hersteller, Format, Lagerort …"><select id="category" aria-label="Kategorie"><option value="">Alle Kategorien</option></select><select id="status" aria-label="Bestandsstatus"><option value="">Alle Bestände</option><option value="low">Mindestbestand erreicht</option><option value="empty">Kein Bestand</option><option value="ok">Bestand ausreichend</option></select><button class="btn" id="refresh" title="Aktualisieren">↻ Aktualisieren</button></div>
<div class="table-head" aria-hidden="true"><span>Artikel</span><span>Kategorie / Lagerort</span><span>Bestand</span><span>Mindestbestand</span><span>Status</span><span></span></div><div id="list"><p class="empty-state">Materialien werden geladen …</p></div></section><p id="result" class="result" role="status"></p></main></div>
<dialog id="detail" aria-labelledby="detailTitle"><div class="dialog-head"><div><h2 id="detailTitle">Artikel</h2><p id="detailSub" class="sub"></p></div><button class="btn close" data-close="detail" aria-label="Schließen">×</button></div><div class="detail-summary"><div class="stat"><span>Aktueller Bestand</span><strong id="detailStock"></strong></div><div class="stat"><span>Mindestbestand</span><strong id="detailMin"></strong></div><div class="stat"><span>Lagerort</span><strong id="detailLocation"></strong></div></div><section id="detailSpecs" class="material-specs" aria-label="Materialdaten" hidden><div id="specValues"></div><p id="specNotes"></p></section><div class="section-title"><h3>Warenbewegungen</h3><button class="btn" id="edit" hidden>Artikel bearbeiten</button></div>
<form id="book" class="booking" hidden><div class="form-grid"><label class="field">Bewegung<select name="direction"><option value="in">Wareneingang</option><option value="out">Materialentnahme</option><option value="count" id="inventoryOption" hidden>Inventurkorrektur</option></select></label><label class="field"><span id="quantityLabel">Menge</span><input name="quantity" type="number" min="0.001" max="1000000000" step="0.001" required></label><label class="field wide">Beleg / Auftragsnummer (optional)<input name="reference" maxlength="100" placeholder="z. B. Lieferschein 123 oder Auftrag 27145"></label><label class="field wide"><span id="noteLabel">Bemerkung (optional)</span><input name="note" maxlength="300" placeholder="z. B. beschädigte Ware"></label></div><p id="inventoryPreview" class="inventory-preview" aria-live="polite" hidden></p><p id="bookError" class="error" role="alert"></p><div class="footer"><button class="btn primary" id="bookSubmit" type="submit">Bewegung buchen</button></div></form>
<div id="history" class="history" aria-live="polite"></div><button class="btn" id="more" hidden style="margin-top:10px">Ältere Bewegungen laden</button></dialog>
<dialog id="editor" aria-labelledby="editorTitle"><div class="dialog-head"><h2 id="editorTitle">Artikel anlegen</h2><button class="btn close" data-close="editor" aria-label="Schließen">×</button></div><form id="article"><div class="form-grid"><label class="field">Artikelnummer<input name="sku" maxlength="60" required></label><label class="field">Bezeichnung<input name="name" maxlength="160" required></label><label class="field">Kategorie<select name="category" required></select></label><label class="field">Lagerort<input name="location" maxlength="100" required></label><label class="field">Mengeneinheit<select name="unit" required></select></label><label class="field">Mindestbestand<input name="minimum" type="number" min="0" max="1000000000" step="0.001" required value="0"></label><label class="field">Hersteller / Marke (optional)<input name="manufacturer" maxlength="100" placeholder="z. B. Papierhersteller"></label><label class="field">Format / Abmessungen (optional)<input name="format" maxlength="100" placeholder="z. B. 320 × 450 mm"></label><label class="field">Grammatur (g/m², optional)<input name="grammage" type="number" min="1" max="2000" step="1" placeholder="135"></label><label class="field wide">Materialnotiz (optional)<textarea name="notes" maxlength="400" rows="2" placeholder="z. B. Laufrichtung, Oberfläche oder Besonderheiten"></textarea></label></div><p class="sub" id="unitHint">Der Anfangsbestand ist 0. Den tatsächlichen Bestand über einen Wareneingang erfassen.</p><p id="articleError" class="error" role="alert"></p><div class="footer"><button class="btn" type="button" data-close="editor">Abbrechen</button><button type="submit" class="btn primary">Speichern</button></div></form></dialog>
<script>${materialModelScript}
const DEMO=${demo};
${materialClientScript}
</script></body></html>`;
}

// Keep the browser program as literal source, independent of Wrangler/esbuild transforms.
const materialClientScript=String.raw`(function materialClient(){
 const $=id=>document.getElementById(id);
 const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 const categoryColors=['#abd6f0','#b6e4ce','#cec5f0','#f8ccad','#efb9c9'];
 const format=(m)=>new Intl.NumberFormat('de-DE',{maximumFractionDigits:3}).format(m/1000);
 const quantity=(m,unit)=>format(m)+' '+unit;
 const date=value=>{const s=String(value).replace(' ','T');const d=new Date(s.endsWith('Z')?s:s+'Z');return Number.isNaN(d.getTime())?value:new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}).format(d)};
 const status=a=>a.stock_milli===0?'empty':a.stock_milli<=a.minimum_milli?'low':'ok';
 const statusText={empty:'Kein Bestand',low:'Mindestbestand',ok:'Ausreichend'};
 const spec=a=>[a.manufacturer,a.format,a.grammage?a.grammage+' g/m²':''].filter(Boolean).join(' · ');
 const shortage=a=>Math.max(0,a.minimum_milli-a.stock_milli);
 let items=[],role='',active=null,editing=null,cursor=null,historyToken=0,detailToken=0,busy=false,loading=false;
 const demoItems=[],demoHistory=new Map();let seq=0;
 function addSample(sku,name,category,location,unit,stock,minimum,details={}){
  const id='demo-'+sku,a={id,sku,name,category,location,unit,stock_milli:stock*1000,minimum_milli:minimum*1000,revision:1,has_movements:stock>0?1:0,manufacturer:'',format:'',grammage:null,notes:'',...details};
  demoItems.push(a);demoHistory.set(id,stock>0?[{seq:++seq,direction:'in',quantity_milli:stock*1000,stock_after_milli:stock*1000,unit,note:'Muster-Wareneingang',reference:'MUSTER-LS-01',kind:'regular',counted_milli:null,actor_initials:'DEMO',created_at:'2026-12-19T08:00:00Z'}]:[]);
 }
 if(DEMO){
  addSample('PAP-001','Musterpapier 135 g · SRA3','Papier','Papierlager A · 01','Bogen',18500,5000,{manufacturer:'Musterpapier AG',format:'320 × 450 mm (SRA3)',grammage:135,notes:'Gestrichen, matt · Laufrichtung prüfen'});
  addSample('PAP-002','Musterkarton 300 g · SRA3','Papier','Papierlager A · 02','Bogen',800,1500,{manufacturer:'Musterpapier AG',format:'320 × 450 mm (SRA3)',grammage:300});
  addSample('FOL-001','Musterfolie weiß matt · 137 cm','Folien','Rollenlager B · 01','m',42.5,20,{format:'137 cm Rollenbreite',manufacturer:'Musterfolien'});
  addSample('TIN-001','Mustertinte Cyan · 440 ml','Tinte','Schrank C · 01','Stück',3,2);
  addSample('TIN-002','Mustertinte Magenta · 440 ml','Tinte','Schrank C · 02','Stück',0,2);
  addSample('LAM-001','Musterlaminat glänzend · 137 cm','Laminat','Rollenlager B · 03','m',12,20);
  addSample('VER-001','Musterkarton Versand · 300 × 220','Verbrauchsmaterial','Versand D · 02','Stück',180,50);
 }
 async function api(path,method='GET',data){
  if(DEMO){
   if(path==='/api/v2/me')return {role:'admin'};
   if(path==='/api/v2/materials'&&method==='GET')return {materials:demoItems.map(a=>({...a}))};
   if(path==='/api/v2/materials'&&method==='POST'){
    const a=validateArticle(data);if(!a)throw Error('Artikelstammdaten oder Mindestbestand ungültig');
    if(demoItems.some(x=>x.sku.toUpperCase()===a.sku.toUpperCase()))throw Error('Artikelnummer bereits vergeben');
    const material={...a,id:crypto.randomUUID(),stock_milli:0,revision:1,has_movements:0};demoItems.push(material);demoHistory.set(material.id,[]);return {material:{...material}};
   }
   const url=new URL(path,location.origin),parts=url.pathname.split('/'),a=demoItems.find(x=>x.id===parts[4]);
   if(!a)throw Error('Artikel nicht gefunden');
   if(parts[5]==='movements'){
    if(method==='GET'){const rows=demoHistory.get(a.id).filter(x=>x.seq<Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER));return {movements:rows.slice(0,50),next:rows.length>50?rows[49].seq:null}}
    const m=validateMovement(data,a.unit,a.stock_milli);if(!m)throw Error('Bewegung oder Menge ungültig');
    if(data.revision!==a.revision)throw Error('Bestand wurde zwischenzeitlich geändert');
    if(m.kind==='inventory'&&m.quantity_milli===0)return {material:{...a},unchanged:true};
    const next=a.stock_milli+(m.direction==='in'?m.quantity_milli:-m.quantity_milli);
    if(next<0||next>MAX_MILLI)throw Error(next<0?'Nicht genug Bestand vorhanden':'Maximalbestand überschritten');
    a.stock_milli=next;a.revision++;a.has_movements=1;
    demoHistory.get(a.id).unshift({...m,seq:++seq,stock_after_milli:next,unit:a.unit,actor_initials:'DEMO',created_at:new Date().toISOString()});
    return {material:{...a}};
   }
   if(method==='PUT'){
    const update=validateArticle({...a,...data});if(!update)throw Error('Artikelstammdaten oder Mindestbestand ungültig');
    if(data.revision!==a.revision)throw Error('Artikel wurde zwischenzeitlich geändert');
    if(demoItems.some(x=>x.id!==a.id&&x.sku.toUpperCase()===update.sku.toUpperCase()))throw Error('Artikelnummer bereits vergeben');
    if(a.has_movements&&a.unit!==update.unit)throw Error('Mengeneinheit nach erster Lagerbewegung nicht mehr änderbar');
    Object.assign(a,update);a.revision++;return {material:{...a}};
   }
   return {material:{...a}};
  }
  const opts={method,credentials:'same-origin',cache:'no-store'};
  if(method!=='GET'){opts.headers={'Content-Type':'application/json','X-Requested-With':'PrintPilotMini'};opts.body=JSON.stringify(data)}
  const r=await fetch(path,opts),result=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(result.error||'HTTP '+r.status);return result;
 }
 const canBook=()=>role==='admin'||role==='user';
 function option(element,value){element.append(node('option','',value))}
 for(const c of CATEGORIES){option($('category'),c);option($('article').elements.category,c)}
 for(const u of UNITS)option($('article').elements.unit,u);
 function render(){
  $('total').textContent=items.length;
  $('low').textContent=items.filter(a=>a.stock_milli<=a.minimum_milli).length;
  $('zero').textContent=items.filter(a=>a.stock_milli===0).length;
  const search=$('search').value.toLocaleLowerCase('de-DE').trim(),cat=$('category').value,state=$('status').value;
  const visible=items.filter(a=>(!cat||a.category===cat)&&(!state||(state==='low'?a.stock_milli<=a.minimum_milli:status(a)===state))&&[a.sku,a.name,a.location,a.manufacturer,a.format,a.grammage?' '+a.grammage+' g/m²':'',a.notes].some(s=>String(s??'').toLocaleLowerCase('de-DE').includes(search))).sort((a,b)=>a.name.localeCompare(b.name,'de'));
  $('list').replaceChildren();$('result').textContent=visible.length+' von '+items.length+' Artikeln';
  if(!visible.length){$('list').append(node('p','empty-state',items.length?'Keine Artikel gefunden.':'Noch keine Artikel angelegt.'));return}
  for(const a of visible){
   const row=node('button','item');row.type='button';row.style.setProperty('--accent',categoryColors[CATEGORIES.indexOf(a.category)]||'#abd6f0');
   const title=node('div','item-title'),swatch=node('span','swatch'),identity=node('div');identity.append(node('span','name',a.name),node('span','sku',a.sku));if(spec(a))identity.append(node('span','spec-line',spec(a)));title.append(swatch,identity);
   const catcell=node('div','catcell');catcell.append(node('span','category',a.category),node('span','location',a.location));
   const stock=node('div','stockcell amount');stock.append(node('span','mobile-label','Bestand'),node('span','',quantity(a.stock_milli,a.unit)));
   const min=node('div','mincell minimum');min.append(node('span','mobile-label','Mindestbestand'),node('span','',quantity(a.minimum_milli,a.unit)));
   const stateCell=node('div','statecell');stateCell.append(node('span','badge '+status(a),statusText[status(a)]));if(shortage(a)>0)stateCell.append(node('span','shortfall','Fehlen: '+quantity(shortage(a),a.unit)));
   const arrow=node('span','chevron','›');arrow.setAttribute('aria-hidden','true');row.append(title,catcell,stock,min,stateCell,arrow);row.onclick=()=>openDetail(a.id);$('list').append(row);
  }
 }
 async function refresh(){
  if(loading)return;loading=true;$('refresh').disabled=true;
  try{const [current,me]=await Promise.all([api('/api/v2/materials'),api('/api/v2/me')]);items=current.materials;role=me.role;$('new').hidden=role!=='admin';render()}
  catch(e){$('result').textContent='Materiallager konnte nicht geladen werden: '+e.message;$('list').replaceChildren(node('p','empty-state','Bitte aktualisieren. Für 2.1 ist eine eigene vorbereitete Testdatenbank erforderlich.'));$('new').hidden=true}
  finally{loading=false;$('refresh').disabled=false}
 }
 function updateItem(a){const i=items.findIndex(x=>x.id===a.id);if(i<0)items.push(a);else items[i]=a;render()}
 function syncBooking(){
  if(!active)return;
  const f=$('book'),count=role==='admin'&&f.elements.direction.value==='count',q=f.elements.quantity;
  q.step=WHOLE_UNITS.includes(active.unit)?'1':'0.001';q.min=count?'0':q.step;q.placeholder=active.unit;
  $('quantityLabel').textContent=count?'Gezählter Ist-Bestand':'Menge';
  $('noteLabel').textContent=count?'Korrekturgrund (Pflichtfeld)':'Bemerkung (optional)';
  f.elements.note.required=count;$('bookSubmit').textContent=count?'Bestand korrigieren':'Bewegung buchen';
  $('inventoryPreview').hidden=!count;
  if(count){const actual=toMilli(q.value,active.unit);if(actual===null)$('inventoryPreview').textContent='Gezählten Bestand eingeben – gebucht wird nur die Differenz.';else{const delta=actual-active.stock_milli;$('inventoryPreview').textContent=delta===0?'Keine Differenz zum aktuellen Bestand.':'Korrektur: '+(delta>0?'+':'−')+quantity(Math.abs(delta),active.unit)+' · Neuer Bestand: '+quantity(actual,active.unit)}}
 }
 function paintDetail(a){
  active=a;$('detailTitle').textContent=a.name;$('detailSub').textContent=a.sku+' · '+a.category;
  $('detailStock').textContent=quantity(a.stock_milli,a.unit);$('detailMin').textContent=quantity(a.minimum_milli,a.unit);$('detailLocation').textContent=a.location;
  $('detailSpecs').hidden=!spec(a)&&!a.notes&&!shortage(a);$('specValues').replaceChildren();
  if(spec(a))$('specValues').append(node('p','',spec(a)));
  if(shortage(a)>0)$('specValues').append(node('p','shortfall','Fehlmenge zum Mindestbestand: '+quantity(shortage(a),a.unit)));
  $('specNotes').textContent=a.notes||'';$('specNotes').hidden=!a.notes;
  $('edit').hidden=role!=='admin';$('book').hidden=!canBook();$('inventoryOption').hidden=role!=='admin';$('inventoryOption').disabled=role!=='admin';syncBooking();
 }
 async function openDetail(id){
  const token=++detailToken;historyToken++;cursor=null;
  try{const {material}=await api('/api/v2/materials/'+encodeURIComponent(id));if(token!==detailToken)return;updateItem(material);paintDetail(material);$('book').reset();syncBooking();$('bookError').classList.remove('success');$('bookError').textContent='';$('history').replaceChildren(node('p','sub','Historie wird geladen …'));$('more').hidden=true;if(!$('detail').open)$('detail').showModal();loadHistory(false)}
  catch(e){$('result').textContent='Artikel konnte nicht geladen werden: '+e.message}
 }
 async function loadHistory(append){
  if(!active)return;const id=active.id,token=++historyToken;$('more').disabled=true;
  try{
   const res=await api('/api/v2/materials/'+encodeURIComponent(id)+'/movements'+(append&&cursor?'?before='+cursor:''));
   if(token!==historyToken||active?.id!==id)return;
   if(!append)$('history').replaceChildren();
   if(!res.movements.length&&!append)$('history').append(node('p','sub','Noch keine Warenbewegungen.'));
   for(const m of res.movements){
    const row=node('div','movement'+(m.kind==='inventory'?' inventory':'')),change=node('div'),sum=node('div'),when=node('div','when');
    change.append(node('strong',m.direction,(m.direction==='in'?'+':'−')+quantity(m.quantity_milli,m.unit)),node('small','',m.kind==='inventory'?'Inventurkorrektur':m.direction==='in'?'Wareneingang':'Entnahme'));
    sum.append(node('strong','',quantity(m.stock_after_milli,m.unit)),node('small','','Bestand danach'));
    when.append(node('strong','',m.actor_initials||'–'),node('small','',date(m.created_at)));
    row.append(change,sum,when);if(m.reference)row.append(node('div','movement-note','Beleg: '+m.reference));if(m.note)row.append(node('div','movement-note',m.note));$('history').append(row);
   }
   cursor=res.next;$('more').hidden=!cursor;
  }catch(e){if(token===historyToken){if(!append)$('history').replaceChildren();$('history').append(node('p','error','Historie konnte nicht geladen werden: '+e.message))}}
  finally{if(token===historyToken)$('more').disabled=false}
 }
 function openEditor(a){
  editing=a;const f=$('article');f.reset();$('editorTitle').textContent=a?'Artikel bearbeiten':'Artikel anlegen';$('articleError').textContent='';
  f.elements.unit.disabled=!!(a?.has_movements||a?.has_purchases);
  $('unitHint').textContent=a?(a.has_purchases?'Mengeneinheit ist mit Bestellwesen verknüpft.':a.has_movements?'Mengeneinheit bleibt nach erster Warenbewegung unverändert.':'Mengeneinheit kann bis zur ersten Warenbewegung geändert werden.'):'Der Anfangsbestand ist 0. Den tatsächlichen Bestand über einen Wareneingang erfassen.';
  if(a){for(const k of ['sku','name','category','location','unit','manufacturer','format','grammage','notes'])f.elements[k].value=a[k]??'';f.elements.minimum.value=String(a.minimum_milli/1000)}
  f.elements.minimum.step=WHOLE_UNITS.includes(f.elements.unit.value)?'1':'0.001';$('editor').showModal();
 }
 $('article').elements.unit.onchange=()=>{$('article').elements.minimum.step=WHOLE_UNITS.includes($('article').elements.unit.value)?'1':'0.001'};
 $('article').onsubmit=async e=>{
  e.preventDefault();if(busy||role!=='admin')return;busy=true;const f=e.currentTarget,button=f.querySelector('button[type=submit]');button.disabled=true;$('articleError').textContent='';
  const data=Object.fromEntries(new FormData(f));data.unit=f.elements.unit.value;if(editing)data.revision=editing.revision;
  try{const {material}=await api('/api/v2/materials'+(editing?'/'+encodeURIComponent(editing.id):''),editing?'PUT':'POST',data);updateItem(material);$('editor').close();if($('detail').open&&active?.id===material.id)paintDetail(material);$('result').textContent='Artikel gespeichert.'}
  catch(err){$('articleError').textContent=err.message+' · Bei geändertem Artikel Übersicht aktualisieren.'}
  finally{busy=false;button.disabled=false}
 };
 $('book').elements.direction.onchange=syncBooking;
 $('book').elements.quantity.oninput=syncBooking;
 $('book').onsubmit=async e=>{
  e.preventDefault();if(busy||!active||!canBook())return;busy=true;const f=e.currentTarget,button=f.querySelector('button[type=submit]');button.disabled=true;$('bookError').textContent='';
  const data=Object.fromEntries(new FormData(f)),id=active.id;data.revision=active.revision;
  try{const {material,unchanged}=await api('/api/v2/materials/'+encodeURIComponent(id)+'/movements','POST',data);updateItem(material);if(active?.id===id){paintDetail(material);f.reset();syncBooking();$('bookError').classList.add('success');$('bookError').textContent=unchanged?'Keine Differenz – keine Lagerbewegung gebucht.':data.direction==='count'?'Inventurkorrektur gebucht.':'Bewegung gebucht.';loadHistory(false)}}
  catch(err){$('bookError').classList.remove('success');$('bookError').textContent=err.message+' · Bei geändertem Bestand Artikel neu öffnen.'}
  finally{busy=false;button.disabled=false}
 };
 $('new').onclick=()=>openEditor(null);$('edit').onclick=()=>openEditor(active);$('more').onclick=()=>loadHistory(true);$('refresh').onclick=refresh;
 for(const id of ['search','category','status'])$(id).addEventListener(id==='search'?'input':'change',render);
 document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{if(!busy)$(b.dataset.close).close()});
 for(const id of ['detail','editor'])$(id).addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 $('detail').addEventListener('close',()=>{active=null;historyToken++;detailToken++});
 refresh();
})();`;
