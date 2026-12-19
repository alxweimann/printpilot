import {materialHtml} from './material-ui.js';
import {materialModelScript} from './material-model.js';
export function purchaseHtml(demo=false){
 const baseCss=materialHtml(false).split('<style>')[1].split('</style>')[0];
 return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bestellwesen · PrintPilot Mini 2.1</title><style>${baseCss}
 .tabs{display:flex;gap:7px;flex-wrap:wrap;margin:0 0 16px}.tabs button{flex:0 1 auto}.tabs button.active{background:#abd6f0;color:#102637;border-color:#cfe8f9}.purchase-list{display:grid;gap:9px}.purchase-row{display:grid;grid-template-columns:minmax(170px,1.8fr) minmax(110px,1fr) minmax(110px,1fr) minmax(100px,.9fr) auto;align-items:center;gap:15px;padding:15px;background:linear-gradient(145deg,#222832,#1a222e);border:1px solid var(--line);border-radius:8px;min-width:0}.purchase-row>*{min-width:0;overflow-wrap:anywhere}.purchase-row small{color:var(--muted);display:block;margin-top:3px;font-size:11px}.purchase-row .shortfall{font-size:13px}.purchase-row .btn{justify-self:end}.purchase-row .amount{font-size:15px}.purchase-title{font-size:15px;font-weight:700;line-height:1.35}.pstatus{font-size:12px;padding:5px 8px;display:inline-flex;border-radius:5px;background:#a9c8ef22;color:#b9daf6;font-weight:700}.pstatus.requested,.pstatus.partial{background:#f8ccad22;color:#f8ccad}.pstatus.approved{background:#cec5f022;color:#cec5f0}.pstatus.received{background:#b6e4ce22;color:#b6e4ce}.pstatus.rejected,.pstatus.cancelled{background:#efb9c922;color:#efb9c9}.pactions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-bottom:12px}.purchase-progress{height:5px;border-radius:4px;background:#ffffff16;margin-top:6px;overflow:hidden}.purchase-progress i{height:100%;display:block;background:var(--mint)}.detail-actions{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}.order-fields{padding:13px;background:#101a2888;border-radius:8px;overflow-wrap:anywhere}.order-fields p{margin:5px 0}.event{padding:10px 12px;border:1px solid var(--line);border-radius:6px;margin:6px 0;overflow-wrap:anywhere}.event strong{font-size:12px}.event p{font-size:12px;margin:4px 0}.event small{display:block;color:var(--muted)}.danger-btn{color:#efb9c9}.sectionbar{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:9px;margin-bottom:12px}.sectionbar h2{margin:0}.price{color:var(--mint)}.stat strong{font-variant-numeric:tabular-nums}
 @media(max-width:950px){.purchase-row{grid-template-columns:minmax(150px,1.5fr) 1fr 1fr;gap:9px}.purchase-row .btn{justify-self:start}.purchase-row .actioncell{grid-column:3;grid-row:2}.purchase-row .statecell{grid-column:2;grid-row:2}}
 @media(max-width:580px){.purchase-row{grid-template-columns:1fr 1fr;gap:10px}.purchase-row .primarycell{grid-column:1/-1}.purchase-row .actioncell,.purchase-row .statecell{grid-row:auto;grid-column:auto}.purchase-row .actioncell{justify-self:end}.tabs button{flex:1;font-size:12px;padding:8px}.purchase-title{font-size:14px}.pstatus{font-size:11px}}
 .group-choice{display:flex;align-items:flex-start;gap:12px;padding:12px;border:1px solid var(--line);border-radius:8px;margin:6px 0}.group-choice input{width:20px;height:20px;min-height:20px;padding:0;margin-top:3px;accent-color:#b6e4ce;flex:none}.group-choice span{overflow-wrap:anywhere}.group-choice small{display:block;color:var(--muted);margin-top:4px}.group-line{display:flex;gap:12px;align-items:center;justify-content:space-between}.group-line>div{min-width:0}.group-line button{flex:none}.group-link{color:#abd6f0}.print-view{background:#0d1520;min-height:100vh;padding:20px}.print-toolbar{max-width:900px;margin:0 auto 15px;display:flex;gap:8px;justify-content:space-between;align-items:center;flex-wrap:wrap}.print-sheet{color-scheme:light;margin:auto;max-width:900px;box-sizing:border-box;background:#fff;color:#18212b;padding:clamp(16px,5vw,45px);border-radius:5px;font:14px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}.print-sheet h1{font-size:30px;letter-spacing:-.7px;color:#18212b;margin:0 0 7px}.print-sheet h2{color:#18212b;font-size:16px;margin:15px 0 4px}.print-sheet p{margin:4px 0;white-space:pre-wrap}.print-head{display:flex;justify-content:space-between;gap:18px;flex-wrap:wrap;border-bottom:2px solid #293848;padding-bottom:18px}.print-meta{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:15px 0}.print-table-wrap{overflow-x:auto}.print-table{width:100%;border-collapse:collapse;font:13px/1.4 system-ui,sans-serif;table-layout:fixed}.print-table th,.print-table td{text-align:left;padding:9px 5px;border-bottom:1px solid #c9cfd5;vertical-align:top;overflow-wrap:anywhere}.print-table th:nth-child(1){width:7%}.print-table th:nth-child(2){width:39%}.print-table th:nth-child(3){width:17%}.print-table th:nth-child(4){width:19%}.print-table th:nth-child(5){width:18%}.print-table th:last-child,.print-table td:last-child{text-align:right}.print-table small{display:block;color:#4b5563;font-size:11px}.print-total{font-weight:700;font-size:17px;text-align:right;padding-top:14px}.print-warning{color:#9e2424;border:1px solid #bf5555;padding:8px;margin:12px 0;font-weight:700}.print-sheet .sub{color:#56606b}.print-footer{margin-top:28px;border-top:1px solid #c9cfd5;padding-top:12px}.print-view[hidden]{display:none}.document-mode .layout{display:none}
 @media(max-width:580px){.print-view{padding:10px}.print-meta{grid-template-columns:1fr;gap:5px}.print-toolbar{gap:7px}.print-table{min-width:490px}}
 @media print{@page{size:A4;margin:13mm}html,body{background:#fff!important;color:#18212b!important;overflow:visible!important;margin:0!important;padding:0!important}.layout,dialog,.print-toolbar{display:none!important}.print-view,.print-sheet{background:#fff!important;color:#18212b!important;margin:0!important;padding:0!important;min-height:0!important;max-width:none!important;width:100%!important;border-radius:0!important;box-shadow:none!important}.print-table-wrap{overflow:visible!important}.print-table{min-width:0!important;table-layout:fixed!important}.print-table thead{display:table-header-group}.print-table tr,.print-meta,.print-head,.print-total{break-inside:avoid}.print-sheet h2{break-after:avoid}.print-sheet{font-size:11pt}.print-sheet .sub{color:#333!important}body:not(.document-mode) .layout{display:block!important}}
 </style></head><body><div class="layout"><aside class="sidebar"><div class="brand">PRINTPILOT<small>MINI 2.1</small></div><a class="nav" href="/preview-21">▦ &nbsp; Produktionsplan</a><a class="nav" href="/materials">▣ &nbsp; Materiallager</a><a class="nav active" href="/purchases" aria-current="page">▤ &nbsp; Bestellwesen</a><a class="nav" href="/messenger">◉ &nbsp; Messenger</a></aside><main>
 <header class="topbar"><div><a class="back sub" href="/materials">‹ Materiallager</a><h1>Bestellwesen</h1><p class="sub">Materialbedarf, Lieferanten und Wareneingänge</p></div><button id="newRequest" class="btn primary" hidden>＋ Material anfordern</button></header>
 <div class="banner">${demo?'ÖFFENTLICHE DESIGNVORSCHAU · Erfundenes Musterlager. Änderungen bleiben nur auf dieser geöffneten Seite. Es werden keine echten Bestellungen versendet.':'2.1-Testumgebung · Bestellungen werden intern verwaltet; es werden keine E-Mails an Lieferanten versendet.'}</div>
 <section class="stats" aria-label="Bestellübersicht"><div class="stat alert"><span>Offener Materialbedarf</span><strong id="needTotal">–</strong></div><div class="stat"><span>Warten auf Freigabe</span><strong id="requestTotal">–</strong></div><div class="stat"><span>Offene Bestellpositionen</span><strong id="orderTotal">–</strong></div></section>
 <div class="tabs" role="group" aria-label="Ansicht"><button class="btn active" data-tab="needs">Materialbedarf</button><button class="btn" data-tab="orders">Bestellungen</button><button class="btn" data-tab="groups">Sammelbestellungen</button><button class="btn" data-tab="suppliers">Lieferanten</button><button class="btn" data-tab="offers">Lieferantenartikel</button></div>
 <div class="sectionbar"><h2 id="sectionTitle">Materialbedarf</h2><div class="pactions" id="sectionActions"></div></div><div class="purchase-list" id="purchaseList" aria-live="polite"><p class="empty-state">Bestellwesen wird geladen …</p></div><p id="message" class="result" role="status"></p>
 </main></div>
 <section id="printView" class="print-view" hidden aria-labelledby="documentTitle"><div class="print-toolbar"><button id="backDocument" class="btn">‹ Zurück zum Bestellwesen</button><button id="printDocument" class="btn primary">Drucken / als PDF speichern</button></div><article class="print-sheet" id="printSheet"></article></section>
 <dialog id="formDialog" aria-labelledby="formTitle"><div class="dialog-head"><h2 id="formTitle"></h2><button class="btn close" data-dismiss="formDialog" aria-label="Schließen">×</button></div><form id="purchaseForm"><p class="sub" id="formHint"></p><div id="formFields" class="form-grid" style="margin-top:12px"></div><p id="formError" class="error" role="alert"></p><div class="footer"><button class="btn" type="button" data-dismiss="formDialog">Abbrechen</button><button class="btn primary" id="submitForm" type="submit">Speichern</button></div></form></dialog>
 <dialog id="orderDialog" aria-labelledby="orderTitle"><div class="dialog-head"><div><h2 id="orderTitle"></h2><p class="sub" id="orderSub"></p></div><button class="btn close" data-dismiss="orderDialog" aria-label="Schließen">×</button></div><div id="orderDetail" class="order-fields"></div><div id="orderActions" class="detail-actions"></div><h3 id="historyHeading">Verlauf und Wareneingänge</h3><div id="orderHistory" aria-live="polite"></div></dialog>
 <script>${materialModelScript}
 const DEMO=${demo};
 ${purchaseClient}
 </script></body></html>`;
}
const purchaseClient=String.raw`(function(){
 const P='/api/v2/purchases',$=id=>document.getElementById(id);
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 const btn=(label,action,cls='btn')=>{const b=el('button',cls,label);b.type='button';b.onclick=action;return b};
 const money=c=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(c/100);
 const qty=(n,u)=>new Intl.NumberFormat('de-DE',{maximumFractionDigits:3}).format(n/1000)+' '+u;
 const when=s=>{const d=new Date(String(s).replace(' ','T').replace(/(?<!Z)$/,'Z'));return Number.isNaN(d.getTime())?s:new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}).format(d)};
 const labels={requested:'Angefordert',approved:'Freigegeben',ordered:'Bestellt',partial:'Teillieferung',received:'Geliefert',rejected:'Abgelehnt',cancelled:'Storniert'};
 const eventLabels={request:'Anforderung',approve:'Freigabe',order:'Bestellung erfasst',reject:'Abgelehnt',cancel:'Storniert',receipt:'Wareneingang',group_create:'Sammelbestellung erstellt',group_order:'Sammelbestellung bestellt',group_cancel:'Sammelbestellung storniert'};
 const openStatuses=['requested','approved','ordered','partial'];
 let state={materials:[],suppliers:[],offers:[],orders:[],groups:[]},role='',activeTab='needs',orderFilter='',busy=false,handler=null,historyToken=0,selectedOrder=null;
 const admin=()=>role==='admin',canRequest=()=>admin()||role==='user';
 const mat=id=>state.materials.find(m=>m.id===id),sup=id=>state.suppliers.find(s=>s.id===id);
 const openQuantity=m=>state.orders.filter(o=>o.material_id===m.id&&openStatuses.includes(o.status)).reduce((n,o)=>n+o.quantity_milli-o.received_milli,0);
 const deficit=m=>Math.max(0,m.minimum_milli-m.stock_milli),needed=m=>Math.max(0,deficit(m)-m.pending_milli);
 // Offline mock state, no network and no durable storage.
 const sampleMat=[['PAP-001','Musterpapier 135 g · SRA3','Papier','Bogen',18500,5000],['PAP-002','Musterkarton 300 g · SRA3','Papier','Bogen',800,1500],['FOL-001','Musterfolie weiß matt · 137 cm','Folien','m',42.5,20],['TIN-001','Mustertinte Cyan · 440 ml','Tinte','Stück',3,2],['TIN-002','Mustertinte Magenta · 440 ml','Tinte','Stück',0,2],['LAM-001','Musterlaminat glänzend · 137 cm','Laminat','m',12,20],['VER-001','Musterkarton Versand · 300 × 220','Verbrauchsmaterial','Stück',180,50]];
 const mock={materials:sampleMat.map(([sku,name,category,unit,stock,min])=>({id:'demo-'+sku,sku,name,category,unit,stock_milli:stock*1000,minimum_milli:min*1000})),suppliers:[{id:'s1',name:'Muster Papierhandel',contact:'Demo Einkauf',email:'',phone:'',customer_no:'TEST-101',address:'Musterweg 1\n00000 Musterstadt',notes:'',revision:1},{id:'s2',name:'Muster Folien & Tinte',contact:'Demo Service',email:'',phone:'',customer_no:'TEST-102',address:'Beispielstraße 12\n00000 Musterstadt',notes:'',revision:1}],offers:[{id:'of1',supplier_id:'s1',material_id:'demo-PAP-002',supplier_sku:'M-KART-300',price_cents:8500,basis_milli:1000000,revision:1},{id:'of2',supplier_id:'s2',material_id:'demo-TIN-002',supplier_sku:'M-MAG-440',price_cents:6900,basis_milli:1000,revision:1},{id:'of3',supplier_id:'s2',material_id:'demo-LAM-001',supplier_sku:'M-LAM-137',price_cents:320,basis_milli:1000,revision:1}],orders:[],groups:[]};
 const mockEvents=new Map(),mockReceipts=new Map();
 function record(o,action,note=''){if(!mockEvents.has(o.id))mockEvents.set(o.id,[]);mockEvents.get(o.id).unshift({action,status:o.status,note,actor_initials:'DEMO',created_at:new Date().toISOString()})}
 if(DEMO){
  const o={id:'demo-order-1',order_no:'B-MUSTER-01',material_id:'demo-PAP-002',unit:'Bogen',quantity_milli:200000,received_milli:0,status:'requested',request_note:'Musteranforderung',requested_initials:'DEMO',revision:1,created_at:'2026-12-19T08:00:00Z'};mock.orders.push(o);record(o,'request',o.request_note);
  // Ready-to-bundle, approved example positions from the same supplier.
  for(const [id,of,quantity,number] of [['demo-order-2','of2',1000,'B-MUSTER-02'],['demo-order-3','of3',4000,'B-MUSTER-03']]){
   const offer=mock.offers.find(x=>x.id===of),m=mock.materials.find(x=>x.id===offer.material_id),supplier=mock.suppliers.find(x=>x.id===offer.supplier_id);
   const item={id,order_no:number,material_id:m.id,unit:m.unit,quantity_milli:quantity,received_milli:0,status:'approved',request_note:'Musteranforderung',requested_initials:'DEMO',revision:2,created_at:'2026-12-19T08:30:00Z',supplier_id:supplier.id,supplier_name:supplier.name,supplier_sku:offer.supplier_sku,price_cents:offer.price_cents,basis_milli:offer.basis_milli,offer_id:offer.id};
   mock.orders.push(item);record({...item,status:'requested'},'request',item.request_note);record(item,'approve');
  }
 }
 function fault(msg){throw Error(msg)}
 async function mockApi(path,method,p){
  if(path==='/api/v2/me')return {role:'admin'};
  if(path===P&&method==='GET'){
   const materials=mock.materials.map(m=>({...m,pending_milli:mock.orders.filter(o=>o.material_id===m.id&&openStatuses.includes(o.status)).reduce((n,o)=>n+o.quantity_milli-o.received_milli,0)}));return structuredClone({...mock,materials});
  }
  const parts=path.slice(P.length).split('/'),type=parts[1],id=parts[2],action=parts[3];
  if(type==='groups'){
   if(!id){
    const supplier=mock.suppliers.find(s=>s.id===p.supplier_id&&s.revision===p.supplierRevision),lines=p.lines||[],note=cleanText(p.note??'',300,false,true),delivery_address=cleanText(p.delivery_address??'',400,false,true);
    if(!supplier||lines.length<2||lines.length>30||new Set(lines.map(l=>l.id)).size!==lines.length||note===null||delivery_address===null)fault('Lieferant und mindestens zwei verschiedene Positionen erforderlich');
    const selected=lines.map(l=>mock.orders.find(o=>o.id===l.id&&o.revision===l.revision&&o.status==='approved'&&!o.group_id&&o.supplier_id===supplier.id));
    if(selected.some(o=>!o))fault('Positionen geändert oder bereits gebündelt');
    const gid=crypto.randomUUID(),g={id:gid,group_no:'SB-'+gid.replaceAll('-','').slice(0,12).toUpperCase(),supplier_id:supplier.id,supplier_name:supplier.name,customer_no:supplier.customer_no,contact:supplier.contact,email:supplier.email,phone:supplier.phone,address:supplier.address,delivery_address,note,position_count:selected.length,status:'approved',revision:1,created_initials:'DEMO',created_at:new Date().toISOString(),changed_initials:'DEMO',changed_at:new Date().toISOString(),change_note:''};
    mock.groups.unshift(g);
    selected.forEach((o,i)=>{const a=mock.materials.find(m=>m.id===o.material_id);Object.assign(o,{group_id:gid,group_position:i+1,document_name:a.name,document_sku:a.sku,document_detail:'',revision:o.revision+1});record(o,'group_create',g.group_no)});
    return {group:g};
   }
   const g=mock.groups.find(x=>x.id===id),lines=mock.orders.filter(o=>o.group_id===id);
   if(!g||g.revision!==p.revision||lines.some(o=>o.status!==g.status||o.received_milli))fault('Sammelbestellung geändert oder bereits geliefert');
   const note=cleanText(p.note??'',300,action==='cancel',true);
   if(note===null||!(action==='order'&&g.status==='approved'||action==='cancel'&&['approved','ordered'].includes(g.status)))fault('Statuswechsel nicht möglich');
   g.status=action==='order'?'ordered':'cancelled';g.revision++;g.changed_at=new Date().toISOString();g.change_note=note;
   lines.forEach(o=>{o.status=g.status;o.revision++;record(o,action==='order'?'group_order':'group_cancel',g.group_no+(note?': '+note:''))});return {group:g};
  }
  if(type==='suppliers'){
   const name=String(p.name||'').trim();if(!name)fault('Lieferantenname erforderlich');
   if(mock.suppliers.some(s=>s.name.toLowerCase()===name.toLowerCase()&&s.id!==id))fault('Lieferantenname bereits vergeben');
   if(id){const s=mock.suppliers.find(x=>x.id===id);if(!s||s.revision!==p.revision)fault('Lieferant geändert');Object.assign(s,p,{name,revision:s.revision+1});return {supplier:s}}
   const s={...p,name,id:crypto.randomUUID(),revision:1};mock.suppliers.push(s);return {supplier:s};
  }
  if(type==='offers'){
   let old=id?mock.offers.find(x=>x.id===id):null;
   const mid=old?.material_id||p.material_id,sid=old?.supplier_id||p.supplier_id,m=mock.materials.find(x=>x.id===mid);
   if(!m||!mock.suppliers.some(s=>s.id===sid))fault('Lieferant und Lagerartikel erforderlich');
   const price=String(p.price).trim(),basis=toMilli(p.basis,m.unit),sku=String(p.supplier_sku||'').trim();
   if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(price)||Number(price)>10000000||!basis||!sku)fault('Artikelnummer, Preis oder Bezugsmenge ungültig');
   if(old){if(old.revision!==p.revision)fault('Lieferantenartikel geändert');Object.assign(old,{supplier_sku:sku,price_cents:Math.round(Number(price)*100),basis_milli:basis,revision:old.revision+1});return {offer:old}}
   if(mock.offers.some(x=>x.material_id===mid&&x.supplier_id===sid))fault('Lieferantenartikel existiert bereits');
   const o={id:crypto.randomUUID(),supplier_id:sid,material_id:mid,supplier_sku:sku,price_cents:Math.round(Number(price)*100),basis_milli:basis,revision:1};mock.offers.push(o);return {offer:o};
  }
  if(type==='orders'&&!id){
   const m=mock.materials.find(x=>x.id===p.material_id),amount=m&&toMilli(p.quantity,m.unit);
   if(!m||!amount)fault('Gültige Menge erforderlich');
   const pending=mock.orders.filter(o=>o.material_id===m.id&&openStatuses.includes(o.status)).reduce((n,o)=>n+o.quantity_milli-o.received_milli,0);
   if(p.source==='proposal'&&amount>Math.max(0,m.minimum_milli-m.stock_milli-pending))fault('Bedarf bereits gedeckt');
   const id=crypto.randomUUID(),o={id,order_no:'B-'+id.slice(0,8).toUpperCase(),material_id:m.id,unit:m.unit,quantity_milli:amount,received_milli:0,request_note:p.note||'',source:p.source||'manual',requested_initials:'DEMO',status:'requested',revision:1,created_at:new Date().toISOString()};
   mock.orders.unshift(o);record(o,'request',o.request_note);return {order:o};
  }
  const o=mock.orders.find(x=>x.id===id);if(!o)fault('Bestellung nicht gefunden');
  if(action==='history')return {events:mockEvents.get(id)||[],receipts:mockReceipts.get(id)||[]};
  if(o.revision!==p.revision)fault('Bestellung zwischenzeitlich geändert');
  if(o.group_id&&['order','cancel'].includes(action))fault('Status bitte über die Sammelbestellung ändern');
  if(action==='approve'&&o.status==='requested'){
   const selected=mock.offers.find(x=>x.id===p.offer_id&&x.material_id===o.material_id&&x.revision===p.offerRevision);if(!selected)fault('Lieferantenartikel geändert');
   Object.assign(o,{supplier_id:selected.supplier_id,supplier_name:mock.suppliers.find(s=>s.id===selected.supplier_id).name,supplier_sku:selected.supplier_sku,price_cents:selected.price_cents,basis_milli:selected.basis_milli,offer_id:selected.id,status:'approved'});
  }else if(action==='order'&&o.status==='approved')o.status='ordered';
  else if(action==='reject'&&o.status==='requested'&&p.note?.trim())o.status='rejected';
  else if(action==='cancel'&&['approved','ordered'].includes(o.status)&&!o.received_milli&&p.note?.trim())o.status='cancelled';
  else if(action==='receipt'&&['ordered','partial'].includes(o.status)){
   const m=mock.materials.find(x=>x.id===o.material_id),amount=toMilli(p.quantity,o.unit);if(!amount||!p.reference?.trim())fault('Menge und Beleg erforderlich');
   if(amount>o.quantity_milli-o.received_milli||m.stock_milli+amount>MAX_MILLI)fault('Menge überschreitet offenen Bestellbestand');
   if((mockReceipts.get(id)||[]).some(x=>x.reference.toLowerCase()===p.reference.trim().toLowerCase()))fault('Dieser Lieferschein wurde für die Bestellung bereits gebucht');
   o.received_milli+=amount;m.stock_milli+=amount;o.status=o.received_milli===o.quantity_milli?'received':'partial';
   if(!mockReceipts.has(id))mockReceipts.set(id,[]);mockReceipts.get(id).unshift({quantity_milli:amount,reference:p.reference.trim(),note:p.note,actor_initials:'DEMO',created_at:new Date().toISOString()});
  }else fault('Ungültiger Statuswechsel');
  o.revision++;record(o,action,action==='receipt'?p.reference+' · '+(p.note||''):p.note||'');return {order:o};
 }
 async function api(path,method='GET',data){if(DEMO)return mockApi(path,method,data);const opt={method,credentials:'same-origin',cache:'no-store'};if(method!=='GET'){opt.headers={'content-type':'application/json','X-Requested-With':'PrintPilotMini'};opt.body=JSON.stringify(data)}const res=await fetch(path,opt),j=await res.json().catch(()=>({}));if(!res.ok)throw Error(j.error||'HTTP '+res.status);return j}
 const textCell=(main,sub='',cls='')=>{const c=el('div',cls);c.append(el('strong','',main));if(sub)c.append(el('small','',sub));return c};
 const row=(...cells)=>{const r=el('div','purchase-row');r.append(...cells);return r};
 const statusBadge=o=>el('span','pstatus '+o.status,labels[o.status]||o.status);
 const actions=(...children)=>{const c=el('div','actioncell');c.append(...children);return c};
 const priceText=(o,unit)=>o.price_cents===undefined||o.price_cents===null?'':money(o.price_cents)+' / '+qty(o.basis_milli,unit);
 const groupLines=id=>state.orders.filter(o=>o.group_id===id).sort((a,b)=>a.group_position-b.group_position);
 const groupStatus=g=>{const lines=groupLines(g.id);return g.status!=='ordered'?g.status:lines.length&&lines.every(o=>o.status==='received')?'received':lines.some(o=>o.received_milli>0)?'partial':'ordered'};
 const groupable=sid=>state.orders.filter(o=>o.status==='approved'&&!o.group_id&&o.supplier_id===sid);
 // Integer rounding to cents per position; sum rounded positions, not floating EUR.
 const lineCents=o=>(BigInt(o.quantity_milli)*BigInt(o.price_cents)+BigInt(o.basis_milli)/2n)/BigInt(o.basis_milli);
 const exactMoney=n=>new Intl.NumberFormat('de-DE').format(n/100n)+','+String(n%100n).padStart(2,'0')+' €';
 const totalPrice=lines=>exactMoney(lines.reduce((sum,o)=>sum+lineCents(o),0n));
 const empty=text=>$('purchaseList').append(el('p','empty-state',text));
 function render(){
  const m=state.materials.filter(x=>deficit(x)>0),orders=state.orders;
  $('needTotal').textContent=m.filter(x=>needed(x)>0).length;$('requestTotal').textContent=orders.filter(x=>x.status==='requested').length;$('orderTotal').textContent=orders.filter(x=>['ordered','partial'].includes(x.status)).length;
  $('newRequest').hidden=!canRequest();$('purchaseList').replaceChildren();$('sectionActions').replaceChildren();$('sectionActions').append(btn('↻ Aktualisieren',()=>refresh().catch(()=>{})));
  document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===activeTab);b.setAttribute('aria-pressed',String(b.dataset.tab===activeTab))});
  $('sectionTitle').textContent={needs:'Materialbedarf',orders:'Bestellungen und Anforderungen',groups:'Sammelbestellungen',suppliers:'Lieferanten',offers:'Lieferantenartikel'}[activeTab];
  if(activeTab==='needs'){
   if(!m.length)return empty('Alle Mindestbestände sind gedeckt.');
   for(const a of m){
    const net=needed(a),button=btn('Anfordern',()=>requestForm(a,true),'btn primary');button.disabled=!canRequest()||net<=0;
    $('purchaseList').append(row(textCell(a.name,a.sku+' · '+a.category,'primarycell'),textCell(qty(a.stock_milli,a.unit),'Bestand · Mindestbestand '+qty(a.minimum_milli,a.unit)),textCell(qty(a.pending_milli,a.unit),'Offen angefordert / bestellt'),textCell(qty(net,a.unit),net?'Noch zu beschaffen':'Bedarf bereits gedeckt','statecell shortfall'),actions(button)));
   }
  }else if(activeTab==='orders'){
   const filter=el('select');filter.setAttribute('aria-label','Bestellstatus filtern');for(const [v,t] of [['','Alle Status'],['open','Offene Vorgänge'],...Object.entries(labels)]){const op=el('option','',t);op.value=v;filter.append(op)}filter.value=orderFilter;filter.onchange=()=>{orderFilter=filter.value;render()};$('sectionActions').prepend(filter);
   const filtered=orders.filter(o=>!orderFilter||(orderFilter==='open'?openStatuses.includes(o.status):o.status===orderFilter));if(!filtered.length)return empty(orders.length?'Keine Vorgänge mit diesem Status.':'Noch keine Materialanforderungen vorhanden.');
   for(const o of filtered){
    const a=mat(o.material_id),cell=textCell(qty(o.quantity_milli,o.unit),'Geliefert: '+qty(o.received_milli,o.unit),'amount'),bar=el('div','purchase-progress'),fill=el('i');fill.style.width=(100*o.received_milli/o.quantity_milli)+'%';bar.append(fill);cell.append(bar);
    const st=el('div','statecell');st.append(statusBadge(o));
    $('purchaseList').append(row(textCell(o.order_no+' · '+(a?.name||'Artikel'),o.requested_initials+' · '+when(o.created_at)+(o.group_id?' · '+(state.groups.find(g=>g.id===o.group_id)?.group_no||'Sammelbestellung'):''),'primarycell'),cell,textCell(o.supplier_name||'Noch kein Lieferant',priceText(o,o.unit)),st,actions(btn('Details',()=>openOrder(o.id)))));
   }
  }else if(activeTab==='groups'){
   if(admin())$('sectionActions').append(btn('＋ Sammelbestellung',()=>groupForm(),'btn primary'));
   if(!state.groups.length)return empty('Noch keine Sammelbestellungen. '+(admin()?'Mindestens zwei freigegebene Positionen desselben Lieferanten können gebündelt werden.':''));
   for(const g of state.groups){
    const lines=groupLines(g.id),status=groupStatus(g),received=lines.filter(o=>o.status==='received').length,st=el('div','statecell');st.append(statusBadge({status}));
    $('purchaseList').append(row(textCell(g.group_no,g.supplier_name+' · '+when(g.created_at),'primarycell'),textCell(lines.length+' Positionen',received+' vollständig geliefert'),textCell(admin()?totalPrice(lines):g.created_initials,admin()?'Netto-Bestellwert':'Erstellt von'),st,actions(btn('Details',()=>openGroup(g.id)))));
   }
  }else if(activeTab==='suppliers'){
   if(admin())$('sectionActions').append(btn('＋ Lieferant',()=>supplierForm(),'btn primary'));
   if(!state.suppliers.length)return empty('Noch keine Lieferanten angelegt.');
   for(const s of state.suppliers)$('purchaseList').append(row(textCell(s.name,s.contact||'','primarycell'),textCell(s.email||'',s.phone||''),textCell(s.customer_no?'Kundennr. '+s.customer_no:'',s.notes||''),textCell(String(state.offers.filter(o=>o.supplier_id===s.id).length),'Lieferantenartikel','statecell'),actions(...(admin()?[btn('Bearbeiten',()=>supplierForm(s))]:[]))));
  }else{
   if(admin())$('sectionActions').append(btn('＋ Lieferantenartikel',()=>offerForm(),'btn primary'));
   if(!state.offers.length)return empty('Noch keine Lieferantenartikel angelegt.');
   for(const o of state.offers){const a=mat(o.material_id);$('purchaseList').append(row(textCell(a?.name||'Artikel',a?.sku||'','primarycell'),textCell(sup(o.supplier_id)?.name||'Lieferant',o.supplier_sku),textCell(admin()?priceText(o,a?.unit||''):'Nur Admin',admin()?'Einkaufspreis (netto)':'','price'),el('div','statecell'),actions(...(admin()?[btn('Bearbeiten',()=>offerForm(o))]:[]))))}
  }
 }
 async function refresh(){try{const [d,me]=await Promise.all([api(P),api('/api/v2/me')]);// Reject a mixed group snapshot if a simultaneous change occurred during the API reads.
  const groups=d.groups||[],byId=new Map(groups.map(g=>[g.id,g]));
  if(d.orders.some(o=>o.group_id&&!byId.has(o.group_id))||groups.some(g=>{const lines=d.orders.filter(o=>o.group_id===g.id);return lines.length!==g.position_count||lines.some(o=>g.status==='ordered'?!['ordered','partial','received'].includes(o.status):o.status!==g.status)}))throw Error('Sammelbestellung zwischenzeitlich geändert – bitte aktualisieren');
  state=d;role=me.role;render();$('message').textContent=''}catch(e){$('message').textContent='Bestellwesen nicht verfügbar: '+e.message;$('purchaseList').replaceChildren(el('p','empty-state','Bitte aktualisieren. Falls der Fehler bleibt, muss die separate 2.1-Testdatenbank geprüft werden.'));$('sectionActions').replaceChildren(btn('↻ Aktualisieren',()=>refresh().catch(()=>{})));$('newRequest').hidden=true;state={materials:[],suppliers:[],offers:[],orders:[],groups:[]};role='';throw e}}
 const field=(name,label,opts={})=>({name,label,...opts});
 function form(title,fields,onSubmit,{hint='',submit='Speichern'}={}){
  handler=onSubmit;$('submitForm').disabled=false;$('formTitle').textContent=title;$('formHint').textContent=hint;$('formError').textContent='';$('submitForm').textContent=submit;$('formFields').replaceChildren();
  for(const f of fields){const label=el('label','field'+(f.wide?' wide':''),f.label);const input=f.options?el('select'):f.type==='textarea'?el('textarea'):el('input');input.name=f.name;if(f.options){for(const [v,t] of f.options){const op=el('option','',t);op.value=v;input.append(op)}}else if(f.type!=='textarea')input.type=f.type||'text';if(f.maxLength)input.maxLength=f.maxLength;if(f.min!==undefined)input.min=f.min;if(f.max!==undefined)input.max=f.max;if(f.step!==undefined)input.step=f.step;input.required=!!f.required;if(f.value!==undefined)input.value=f.value;label.append(input);$('formFields').append(label)}
  if($('orderDialog').open)$('orderDialog').close();$('formDialog').showModal();
 }
 const materialOptions=()=>state.materials.map(m=>[m.id,m.sku+' · '+m.name+' ['+m.unit+']']);
 const supplierOptions=()=>state.suppliers.map(s=>[s.id,s.name]);
 function requestForm(m=null,proposal=false){
  if(!state.materials.length){$('message').textContent='Zuerst einen Artikel im Materiallager anlegen.';return}
  form('Material anfordern',[field('material_id','Lagerartikel',{options:proposal&&m?[[m.id,m.sku+' · '+m.name+' ['+m.unit+']']]:materialOptions(),value:m?.id,required:true,wide:true}),field('quantity','Menge in Lagereinheit',{type:'number',min:'0.001',step:'0.001',required:true,value:proposal?String(needed(m)/1000):''}),field('note','Anmerkung (optional)',{type:'textarea',maxLength:300,wide:true})],async d=>api(P+'/orders','POST',{...d,source:proposal&&d.material_id===m?.id?'proposal':'manual'}),{hint:'Eine Anforderung wird erst durch den Administrator freigegeben.',submit:'Anfordern'});
 }
 function supplierForm(s=null){form(s?'Lieferant bearbeiten':'Lieferant anlegen',[field('name','Lieferantenname',{required:true,maxLength:120,value:s?.name,wide:true}),field('contact','Kontaktperson',{maxLength:100,value:s?.contact}),field('customer_no','Kundennummer',{maxLength:80,value:s?.customer_no}),field('email','E-Mail',{type:'email',maxLength:160,value:s?.email}),field('phone','Telefon',{maxLength:80,value:s?.phone}),field('address','Postanschrift',{type:'textarea',maxLength:400,wide:true,value:s?.address}),field('notes','Notizen',{type:'textarea',wide:true,maxLength:400,value:s?.notes})],d=>api(P+'/suppliers'+(s?'/'+s.id:''),s?'PUT':'POST',{...d,revision:s?.revision}));}
 function offerForm(o=null){
  if(!state.materials.length||!state.suppliers.length){$('message').textContent='Zuerst Lagerartikel und Lieferant anlegen.';return}
  const fields=o?[]:[field('supplier_id','Lieferant',{options:supplierOptions(),required:true}),field('material_id','Lagerartikel',{options:materialOptions(),required:true})];
  fields.push(field('supplier_sku','Lieferantenartikelnummer',{required:true,maxLength:100,value:o?.supplier_sku,wide:true}),field('price','Netto-Einkaufspreis in EUR',{type:'number',min:'0',step:'0.01',max:'10000000',required:true,value:o?String(o.price_cents/100):''}),field('basis','Bezugsmenge in Lagereinheit',{type:'number',min:'0.001',step:'0.001',required:true,value:o?String(o.basis_milli/1000):'1'}));
  form(o?'Lieferantenartikel bearbeiten':'Lieferantenartikel anlegen',fields,d=>api(P+'/offers'+(o?'/'+o.id:''),o?'PUT':'POST',{...d,revision:o?.revision}),{hint:'Beispiel: 85,00 EUR pro 1.000 Bogen. Die Bezugsmenge richtet sich nach der Einheit des Lagerartikels.'});
 }
 function groupForm(){
  const suppliers=state.suppliers.filter(s=>groupable(s.id).length>=2);
  if(!suppliers.length){$('message').textContent='Mindestens zwei freigegebene, noch ungebündelte Positionen desselben Lieferanten erforderlich.';return}
  form('Sammelbestellung erstellen',[field('supplier_id','Lieferant',{options:suppliers.map(s=>[s.id,s.name+' · '+groupable(s.id).length+' Positionen']),required:true,wide:true}),field('delivery_address','Lieferanschrift (optional)',{type:'textarea',maxLength:400,wide:true,value:DEMO?'Muster-Druckerei\nMusterweg 9\n00000 Musterstadt':''}),field('note','Bestellhinweis für den Lieferanten (optional)',{type:'textarea',maxLength:300,wide:true})],d=>{
   const selected=[...$('formFields').querySelectorAll('input[name="groupLine"]:checked')].map(e=>({id:e.value,revision:Number(e.dataset.revision)}));
   if(selected.length<2||selected.length>30)fault('Zwei bis 30 Positionen auswählen');
   return api(P+'/groups','POST',{supplier_id:d.supplier_id,supplierRevision:sup(d.supplier_id).revision,note:d.note,delivery_address:d.delivery_address,lines:selected});
  },{hint:'Freigegebene Einzelpositionen werden zu einem Dokument gebündelt. Es wird nichts versendet.',submit:'Sammelbestellung erstellen'});
  const supplier=$('formFields').querySelector('[name="supplier_id"]'),list=el('div','field wide'),heading=el('strong','','Bestellpositionen'),checklist=el('div'),total=el('p','price');
  list.append(heading,checklist,total);$('formFields').insertBefore(list,supplier.closest('label').nextSibling);
  function paint(){
   const eligible=groupable(supplier.value);checklist.replaceChildren();
   eligible.forEach((o,i)=>{
    const label=el('label','group-choice'),input=el('input');input.type='checkbox';input.name='groupLine';input.value=o.id;input.dataset.revision=String(o.revision);input.checked=i<30;
    const desc=el('span');desc.append(el('strong','',mat(o.material_id)?.name||'Artikel'),el('small','',o.order_no+' · '+qty(o.quantity_milli,o.unit)+' · '+exactMoney(lineCents(o))+' netto'));label.append(input,desc);checklist.append(label);
   });
   function tally(){const checked=new Set([...checklist.querySelectorAll('input:checked')].map(e=>e.value)),chosen=eligible.filter(o=>checked.has(o.id));total.textContent=chosen.length+' Positionen · '+totalPrice(chosen)+' netto';$('submitForm').disabled=chosen.length<2||chosen.length>30}
   checklist.onchange=tally;tally();
  }
  supplier.onchange=paint;paint();
 }
 function groupTransition(g,action){
  form(action==='order'?'Sammelbestellung als bestellt markieren':'Sammelbestellung stornieren',[field('note',action==='cancel'?'Begründung (Pflichtfeld)':'Interne Anmerkung (optional)',{type:'textarea',required:action==='cancel',maxLength:300,wide:true})],d=>api(P+'/groups/'+g.id+'/'+action,'POST',{...d,revision:g.revision}),{hint:action==='order'?'Alle Positionen werden intern als bestellt markiert. Es wird keine Bestellung versendet.':'Alle Positionen werden storniert und der Bedarf wird wieder freigegeben.',submit:action==='order'?'Als bestellt markieren':'Sammelbestellung stornieren'});
 }
 function openGroup(id){
  const g=state.groups.find(x=>x.id===id);if(!g)return;selectedOrder=null;historyToken++;
  const lines=groupLines(id),status=groupStatus(g);
  $('orderTitle').textContent=g.group_no;$('orderSub').textContent=g.supplier_name;
  $('orderDetail').replaceChildren(statusBadge({status}),el('p','',lines.length+' Bestellpositionen'),el('p','sub','Erstellt: '+g.created_initials+' · '+when(g.created_at)));
  if(admin()){$('orderDetail').append(el('p','price',totalPrice(lines)+' netto'));if(g.note)$('orderDetail').append(el('p','',g.note))}
  $('orderActions').replaceChildren();
  if(admin()){
   $('orderActions').append(btn('Bestelldokument',()=>showDocument(g,lines),'btn primary'));
   if(status==='approved')$('orderActions').append(btn('Als bestellt markieren',()=>groupTransition(g,'order')));
   if(['approved','ordered'].includes(status))$('orderActions').append(btn('Stornieren',()=>groupTransition(g,'cancel'),'btn danger-btn'));
  }
  $('historyHeading').textContent='Positionen und Lieferstatus';$('orderHistory').replaceChildren();
  for(const o of lines){
   const item=el('div','event group-line'),detail=el('div');detail.append(el('strong','',o.document_name),el('small','',o.order_no+' · '+qty(o.quantity_milli,o.unit)),el('small','',labels[o.status]+' · Geliefert: '+qty(o.received_milli,o.unit)+' · Offen: '+qty(o.quantity_milli-o.received_milli,o.unit)));
   item.append(detail,btn('Position öffnen',()=>openOrder(o.id)));$('orderHistory').append(item);
  }
  if(g.revision>1){$('orderHistory').append(el('p','sub','Letzte Statusänderung: '+g.changed_initials+' · '+when(g.changed_at)));if(admin()&&g.change_note)$('orderHistory').append(el('p','sub',g.change_note))}
  if(!$('orderDialog').open)$('orderDialog').showModal();
 }
 function showDocument(group,lines){
  if(!admin()||!lines.length||(group&&lines.length!==group.position_count)||lines.some(o=>o.price_cents==null||!o.basis_milli))return;
  const single=!group,first=lines[0],number=group?.group_no||first.order_no,status=group?groupStatus(group):first.status,doc=$('printSheet');doc.replaceChildren();
  const head=el('div','print-head'),title=el('div'),meta=el('div');
  title.append(el('h1','','Bestellung'),el('p','',number),el('p','sub',lines.length+' '+(lines.length===1?'Position':'Positionen')));
  title.firstChild.id='documentTitle';meta.append(el('strong','',DEMO?'Muster-Druckerei':'Weimann Print'),el('p','sub','PrintPilot · Bestellwesen'));head.append(title,meta);doc.append(head);
  if(DEMO)doc.append(el('p','print-warning','MUSTERDOKUMENT – nicht zur Bestellung verwenden'));
  if(status==='approved')doc.append(el('p','print-warning','ENTWURF · noch nicht als bestellt erfasst'));
  if(status==='cancelled')doc.append(el('p','print-warning','STORNIERT · ungültig'));
  const info=el('div','print-meta'),recipient=el('div'),reference=el('div');
  recipient.append(el('h2','','Lieferant'),el('p','',group?.supplier_name||first.supplier_name));
  if(group?.address)recipient.append(el('p','',group.address));if(group?.contact)recipient.append(el('p','',group.contact));if(group?.email)recipient.append(el('p','',group.email));if(group?.phone)recipient.append(el('p','',group.phone));
  reference.append(el('h2','','Bestellreferenz'),el('p','',number),el('p','',(group?'Erstellt: ':'Angefordert: ')+when(group?.created_at||first.created_at)),el('p','','Status: '+labels[status]));
  if(group?.customer_no)reference.append(el('p','','Kundennr.: '+group.customer_no));info.append(recipient,reference);doc.append(info);if(group?.delivery_address)doc.append(el('h2','','Lieferanschrift'),el('p','',group.delivery_address));
  const wrap=el('div','print-table-wrap'),table=el('table','print-table'),thead=el('thead'),hr=el('tr');
  for(const label of ['Pos.','Artikel / Lieferanten-Nr.','Menge','Preis netto / Basis','Betrag netto']){const th=el('th','',label);th.scope='col';hr.append(th)}
  thead.append(hr);const tbody=el('tbody');lines.forEach((o,i)=>{
   const a=mat(o.material_id),tr=el('tr'),item=el('td');
   item.append(el('strong','',o.document_name||a?.name||'Artikel'),el('small','',o.supplier_sku),el('small','',o.document_sku||a?.sku||''));if(o.document_detail)item.append(el('small','',o.document_detail));if(group)item.append(el('small','',o.order_no));
   tr.append(el('td','',String(i+1)),item,el('td','',qty(o.quantity_milli,o.unit)),el('td','',priceText(o,o.unit)),el('td','',exactMoney(lineCents(o))));tbody.append(tr);
  });table.append(thead,tbody);wrap.append(table);doc.append(wrap,el('p','print-total','Netto-Gesamtbetrag: '+totalPrice(lines)));
  if(group?.note){doc.append(el('h2','','Bestellhinweis'),el('p','',group.note))}
  const footer=el('div','print-footer');footer.append(el('p','sub','Alle Beträge in EUR netto, ohne ggf. anfallende Steuern und Versandkosten.'));if(single)footer.append(el('p','sub','Einzelposition · Artikelbezeichnung aus aktuellem Materialstamm.'));
  doc.append(footer);if($('orderDialog').open)$('orderDialog').close();$('printView').hidden=false;document.body.classList.add('document-mode');window.scrollTo(0,0);$('backDocument').focus();
 }
 $('printDocument').onclick=()=>window.print();
 $('backDocument').onclick=()=>{$('printView').hidden=true;document.body.classList.remove('document-mode');$('printSheet').replaceChildren();window.scrollTo(0,0)};
 function transition(o,action){
  let fields=[],title={approve:'Anforderung freigeben',order:'Bestellung als bestellt markieren',reject:'Anforderung ablehnen',cancel:'Bestellung stornieren',receipt:'Wareneingang buchen'}[action];
  if(action==='approve'){
   const offers=state.offers.filter(x=>x.material_id===o.material_id);if(!offers.length){$('orderHistory').prepend(el('p','error','Zuerst einen Lieferantenartikel für dieses Material anlegen.'));return}
   fields.push(field('offer_id','Lieferant / Kondition',{options:offers.map(x=>[x.id,(sup(x.supplier_id)?.name||'Lieferant')+' · '+x.supplier_sku+' · '+priceText(x,o.unit)]),required:true,wide:true}));
  }
  if(action==='receipt'){fields.push(field('quantity','Gelieferte Menge ('+o.unit+')',{type:'number',min:'.001',step:'.001',max:String((o.quantity_milli-o.received_milli)/1000),value:String((o.quantity_milli-o.received_milli)/1000),required:true}),field('reference','Lieferschein / Beleg',{required:true,maxLength:60}))}
  fields.push(field('note',['cancel','reject'].includes(action)?'Begründung (Pflichtfeld)':'Anmerkung (optional)',{type:'textarea',required:['cancel','reject'].includes(action),maxLength:action==='receipt'?200:300,wide:true}));
  form(title,fields,d=>api(P+'/orders/'+o.id+'/'+action,'POST',{...d,revision:o.revision,offerRevision:state.offers.find(x=>x.id===d.offer_id)?.revision}),{hint:action==='order'?'Nur interner Statuswechsel. Es wird keine Bestellung an den Lieferanten gesendet.':action==='receipt'?'Die gebuchte Teilmenge erhöht den Lagerbestand und reduziert die offene Bestellung.':'',submit:action==='receipt'?'Wareneingang buchen':title});
 }
 async function openOrder(id){
  const o=state.orders.find(x=>x.id===id);if(!o)return;selectedOrder=id;const token=++historyToken;
  $('orderTitle').textContent=o.order_no;$('orderSub').textContent=mat(o.material_id)?.name||'Material';$('orderDetail').replaceChildren(statusBadge(o),el('p','', 'Angefordert: '+qty(o.quantity_milli,o.unit)),el('p','', 'Geliefert: '+qty(o.received_milli,o.unit)+' · Offen: '+qty(o.quantity_milli-o.received_milli,o.unit)));
  if(o.supplier_name)$('orderDetail').append(el('p','',o.supplier_name+' · '+o.supplier_sku));if(priceText(o,o.unit))$('orderDetail').append(el('p','price',priceText(o,o.unit)));if(o.request_note)$('orderDetail').append(el('p','sub',o.request_note));
  $('orderActions').replaceChildren();
  if(admin()){
   if(o.status==='requested')$('orderActions').append(btn('Freigeben',()=>transition(o,'approve'),'btn primary'),btn('Ablehnen',()=>transition(o,'reject'),'btn danger-btn'));
   if(o.status==='approved'&&!o.group_id)$('orderActions').append(btn('Als bestellt markieren',()=>transition(o,'order'),'btn primary'));
   if(['ordered','partial'].includes(o.status))$('orderActions').append(btn('Wareneingang',()=>transition(o,'receipt'),'btn primary'));
   if(['approved','ordered'].includes(o.status)&&!o.received_milli&&!o.group_id)$('orderActions').append(btn('Stornieren',()=>transition(o,'cancel'),'btn danger-btn'));
  }
  if(o.group_id)$('orderActions').append(btn('‹ Sammelbestellung',()=>openGroup(o.group_id)));
  else if(admin()&&o.supplier_id&&o.price_cents!=null)$('orderActions').append(btn('Bestelldokument',()=>showDocument(null,[o])));
  $('historyHeading').textContent='Verlauf und Wareneingänge';
  $('orderHistory').replaceChildren(el('p','sub','Verlauf wird geladen …'));if(!$('orderDialog').open)$('orderDialog').showModal();
  try{const h=await api(P+'/orders/'+id+'/history');if(token!==historyToken||selectedOrder!==id)return;$('orderHistory').replaceChildren();for(const e of h.events){const r=el('div','event');r.append(el('strong','',eventLabels[e.action]||e.action),el('small','',e.actor_initials+' · '+when(e.created_at)+' · '+(labels[e.status]||e.status)));if(e.note)r.append(el('p','',e.note));$('orderHistory').append(r)}for(const r of h.receipts){const n=el('div','event');n.append(el('strong','price','+'+qty(r.quantity_milli,o.unit)+' · '+r.reference),el('small','',r.actor_initials+' · '+when(r.created_at)));$('orderHistory').append(n)}}catch(e){$('orderHistory').textContent=e.message}
 }
 $('purchaseForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;$('submitForm').disabled=true;$('formError').textContent='';try{await handler(Object.fromEntries(new FormData(e.currentTarget)));$('formDialog').close();await refresh();$('message').textContent='Gespeichert.'}catch(err){$('formError').textContent=err.message;if(!$('formDialog').open)$('message').textContent=err.message}finally{busy=false;$('submitForm').disabled=false}};
 document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{activeTab=b.dataset.tab;render()});
 document.querySelectorAll('[data-dismiss]').forEach(b=>b.onclick=()=>{if(!busy)$(b.dataset.dismiss).close()});
 $('formDialog').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 $('orderDialog').addEventListener('close',()=>{selectedOrder=null;historyToken++});
 $('newRequest').onclick=()=>requestForm();
 refresh().catch(()=>{});
})();`;
