import {materialHtml} from './material-ui.js';
import {materialModelScript} from './material-model.js';
export function purchaseHtml(demo=false){
 const baseCss=materialHtml(false).split('<style>')[1].split('</style>')[0];
 return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bestellwesen · PrintPilot Mini 2.1</title><style>${baseCss}
 .tabs{display:flex;gap:7px;flex-wrap:wrap;margin:0 0 16px}.tabs button{flex:0 1 auto}.tabs button.active{background:#abd6f0;color:#102637;border-color:#cfe8f9}.purchase-list{display:grid;gap:9px}.purchase-row{display:grid;grid-template-columns:minmax(170px,1.8fr) minmax(110px,1fr) minmax(110px,1fr) minmax(100px,.9fr) auto;align-items:center;gap:15px;padding:15px;background:linear-gradient(145deg,#222832,#1a222e);border:1px solid var(--line);border-radius:8px;min-width:0}.purchase-row>*{min-width:0;overflow-wrap:anywhere}.purchase-row small{color:var(--muted);display:block;margin-top:3px;font-size:11px}.purchase-row .shortfall{font-size:13px}.purchase-row .btn{justify-self:end}.purchase-row .amount{font-size:15px}.purchase-title{font-size:15px;font-weight:700;line-height:1.35}.pstatus{font-size:12px;padding:5px 8px;display:inline-flex;border-radius:5px;background:#a9c8ef22;color:#b9daf6;font-weight:700}.pstatus.requested,.pstatus.partial{background:#f8ccad22;color:#f8ccad}.pstatus.approved{background:#cec5f022;color:#cec5f0}.pstatus.received{background:#b6e4ce22;color:#b6e4ce}.pstatus.rejected,.pstatus.cancelled{background:#efb9c922;color:#efb9c9}.pactions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-bottom:12px}.purchase-progress{height:5px;border-radius:4px;background:#ffffff16;margin-top:6px;overflow:hidden}.purchase-progress i{height:100%;display:block;background:var(--mint)}.detail-actions{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}.order-fields{padding:13px;background:#101a2888;border-radius:8px;overflow-wrap:anywhere}.order-fields p{margin:5px 0}.event{padding:10px 12px;border:1px solid var(--line);border-radius:6px;margin:6px 0;overflow-wrap:anywhere}.event strong{font-size:12px}.event p{font-size:12px;margin:4px 0}.event small{display:block;color:var(--muted)}.danger-btn{color:#efb9c9}.sectionbar{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:9px;margin-bottom:12px}.sectionbar h2{margin:0}.price{color:var(--mint)}.stat strong{font-variant-numeric:tabular-nums}
 @media(max-width:950px){.purchase-row{grid-template-columns:minmax(150px,1.5fr) 1fr 1fr;gap:9px}.purchase-row .btn{justify-self:start}.purchase-row .actioncell{grid-column:3;grid-row:2}.purchase-row .statecell{grid-column:2;grid-row:2}}
 @media(max-width:580px){.purchase-row{grid-template-columns:1fr 1fr;gap:10px}.purchase-row .primarycell{grid-column:1/-1}.purchase-row .actioncell,.purchase-row .statecell{grid-row:auto;grid-column:auto}.purchase-row .actioncell{justify-self:end}.tabs button{flex:1;font-size:12px;padding:8px}.purchase-title{font-size:14px}.pstatus{font-size:11px}}
 </style></head><body><div class="layout"><aside class="sidebar"><div class="brand">PRINTPILOT<small>MINI 2.1</small></div><a class="nav" href="/preview-21">▦ &nbsp; Produktionsplan</a><a class="nav" href="/materials">▣ &nbsp; Materiallager</a><a class="nav active" href="/purchases" aria-current="page">▤ &nbsp; Bestellwesen</a></aside><main>
 <header class="topbar"><div><a class="back sub" href="/materials">‹ Materiallager</a><h1>Bestellwesen</h1><p class="sub">Materialbedarf, Lieferanten und Wareneingänge</p></div><button id="newRequest" class="btn primary" hidden>＋ Material anfordern</button></header>
 <div class="banner">${demo?'ÖFFENTLICHE DESIGNVORSCHAU · Erfundenes Musterlager. Änderungen bleiben nur auf dieser geöffneten Seite. Es werden keine echten Bestellungen versendet.':'2.1-Testumgebung · Bestellungen werden intern verwaltet; es werden keine E-Mails an Lieferanten versendet.'}</div>
 <section class="stats" aria-label="Bestellübersicht"><div class="stat alert"><span>Offener Materialbedarf</span><strong id="needTotal">–</strong></div><div class="stat"><span>Warten auf Freigabe</span><strong id="requestTotal">–</strong></div><div class="stat"><span>Offene Bestellungen</span><strong id="orderTotal">–</strong></div></section>
 <div class="tabs" role="group" aria-label="Ansicht"><button class="btn active" data-tab="needs">Materialbedarf</button><button class="btn" data-tab="orders">Bestellungen</button><button class="btn" data-tab="suppliers">Lieferanten</button><button class="btn" data-tab="offers">Lieferantenartikel</button></div>
 <div class="sectionbar"><h2 id="sectionTitle">Materialbedarf</h2><div class="pactions" id="sectionActions"></div></div><div class="purchase-list" id="purchaseList" aria-live="polite"><p class="empty-state">Bestellwesen wird geladen …</p></div><p id="message" class="result" role="status"></p>
 </main></div>
 <dialog id="formDialog" aria-labelledby="formTitle"><div class="dialog-head"><h2 id="formTitle"></h2><button class="btn close" data-dismiss="formDialog" aria-label="Schließen">×</button></div><form id="purchaseForm"><p class="sub" id="formHint"></p><div id="formFields" class="form-grid" style="margin-top:12px"></div><p id="formError" class="error" role="alert"></p><div class="footer"><button class="btn" type="button" data-dismiss="formDialog">Abbrechen</button><button class="btn primary" id="submitForm" type="submit">Speichern</button></div></form></dialog>
 <dialog id="orderDialog" aria-labelledby="orderTitle"><div class="dialog-head"><div><h2 id="orderTitle"></h2><p class="sub" id="orderSub"></p></div><button class="btn close" data-dismiss="orderDialog" aria-label="Schließen">×</button></div><div id="orderDetail" class="order-fields"></div><div id="orderActions" class="detail-actions"></div><h3>Verlauf und Wareneingänge</h3><div id="orderHistory" aria-live="polite"></div></dialog>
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
 const eventLabels={request:'Anforderung',approve:'Freigabe',order:'Bestellung erfasst',reject:'Abgelehnt',cancel:'Storniert',receipt:'Wareneingang'};
 const openStatuses=['requested','approved','ordered','partial'];
 let state={materials:[],suppliers:[],offers:[],orders:[]},role='',activeTab='needs',orderFilter='',busy=false,handler=null,historyToken=0,selectedOrder=null;
 const admin=()=>role==='admin',canRequest=()=>admin()||role==='user';
 const mat=id=>state.materials.find(m=>m.id===id),sup=id=>state.suppliers.find(s=>s.id===id);
 const openQuantity=m=>state.orders.filter(o=>o.material_id===m.id&&openStatuses.includes(o.status)).reduce((n,o)=>n+o.quantity_milli-o.received_milli,0);
 const deficit=m=>Math.max(0,m.minimum_milli-m.stock_milli),needed=m=>Math.max(0,deficit(m)-m.pending_milli);
 // Offline mock state, no network and no durable storage.
 const sampleMat=[['PAP-001','Musterpapier 135 g · SRA3','Papier','Bogen',18500,5000],['PAP-002','Musterkarton 300 g · SRA3','Papier','Bogen',800,1500],['FOL-001','Musterfolie weiß matt · 137 cm','Folien','m',42.5,20],['TIN-001','Mustertinte Cyan · 440 ml','Tinte','Stück',3,2],['TIN-002','Mustertinte Magenta · 440 ml','Tinte','Stück',0,2],['LAM-001','Musterlaminat glänzend · 137 cm','Laminat','m',12,20],['VER-001','Musterkarton Versand · 300 × 220','Verbrauchsmaterial','Stück',180,50]];
 const mock={materials:sampleMat.map(([sku,name,category,unit,stock,min])=>({id:'demo-'+sku,sku,name,category,unit,stock_milli:stock*1000,minimum_milli:min*1000})),suppliers:[{id:'s1',name:'Muster Papierhandel',contact:'Demo Einkauf',email:'',phone:'',customer_no:'TEST-101',notes:'',revision:1},{id:'s2',name:'Muster Folien & Tinte',contact:'Demo Service',email:'',phone:'',customer_no:'TEST-102',notes:'',revision:1}],offers:[{id:'of1',supplier_id:'s1',material_id:'demo-PAP-002',supplier_sku:'M-KART-300',price_cents:8500,basis_milli:1000000,revision:1},{id:'of2',supplier_id:'s2',material_id:'demo-TIN-002',supplier_sku:'M-MAG-440',price_cents:6900,basis_milli:1000,revision:1},{id:'of3',supplier_id:'s2',material_id:'demo-LAM-001',supplier_sku:'M-LAM-137',price_cents:320,basis_milli:1000,revision:1}],orders:[]};
 const mockEvents=new Map(),mockReceipts=new Map();
 function record(o,action,note=''){if(!mockEvents.has(o.id))mockEvents.set(o.id,[]);mockEvents.get(o.id).unshift({action,status:o.status,note,actor_initials:'DEMO',created_at:new Date().toISOString()})}
 if(DEMO){
  const o={id:'demo-order-1',order_no:'B-MUSTER-01',material_id:'demo-PAP-002',unit:'Bogen',quantity_milli:200000,received_milli:0,status:'requested',request_note:'Musteranforderung',requested_initials:'DEMO',revision:1,created_at:'2026-12-19T08:00:00Z'};mock.orders.push(o);record(o,'request',o.request_note);
 }
 function fault(msg){throw Error(msg)}
 async function mockApi(path,method,p){
  if(path==='/api/v2/me')return {role:'admin'};
  if(path===P&&method==='GET'){
   const materials=mock.materials.map(m=>({...m,pending_milli:mock.orders.filter(o=>o.material_id===m.id&&openStatuses.includes(o.status)).reduce((n,o)=>n+o.quantity_milli-o.received_milli,0)}));return structuredClone({...mock,materials});
  }
  const parts=path.slice(P.length).split('/'),type=parts[1],id=parts[2],action=parts[3];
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
 const empty=text=>$('purchaseList').append(el('p','empty-state',text));
 function render(){
  const m=state.materials.filter(x=>deficit(x)>0),orders=state.orders;
  $('needTotal').textContent=m.filter(x=>needed(x)>0).length;$('requestTotal').textContent=orders.filter(x=>x.status==='requested').length;$('orderTotal').textContent=orders.filter(x=>['ordered','partial'].includes(x.status)).length;
  $('newRequest').hidden=!canRequest();$('purchaseList').replaceChildren();$('sectionActions').replaceChildren();$('sectionActions').append(btn('↻ Aktualisieren',()=>refresh().catch(()=>{})));
  document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===activeTab);b.setAttribute('aria-pressed',String(b.dataset.tab===activeTab))});
  $('sectionTitle').textContent={needs:'Materialbedarf',orders:'Bestellungen und Anforderungen',suppliers:'Lieferanten',offers:'Lieferantenartikel'}[activeTab];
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
    $('purchaseList').append(row(textCell(o.order_no+' · '+(a?.name||'Artikel'),o.requested_initials+' · '+when(o.created_at),'primarycell'),cell,textCell(o.supplier_name||'Noch kein Lieferant',priceText(o,o.unit)),st,actions(btn('Details',()=>openOrder(o.id)))));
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
 async function refresh(){try{const [d,me]=await Promise.all([api(P),api('/api/v2/me')]);state=d;role=me.role;render();$('message').textContent=''}catch(e){$('message').textContent='Bestellwesen nicht verfügbar: '+e.message;$('purchaseList').replaceChildren(el('p','empty-state','Die separate 2.1-Testdatenbank muss vorbereitet sein.'));throw e}}
 const field=(name,label,opts={})=>({name,label,...opts});
 function form(title,fields,onSubmit,{hint='',submit='Speichern'}={}){
  handler=onSubmit;$('formTitle').textContent=title;$('formHint').textContent=hint;$('formError').textContent='';$('submitForm').textContent=submit;$('formFields').replaceChildren();
  for(const f of fields){const label=el('label','field'+(f.wide?' wide':''),f.label);const input=f.options?el('select'):f.type==='textarea'?el('textarea'):el('input');input.name=f.name;if(f.options){for(const [v,t] of f.options){const op=el('option','',t);op.value=v;input.append(op)}}else if(f.type!=='textarea')input.type=f.type||'text';if(f.maxLength)input.maxLength=f.maxLength;if(f.min!==undefined)input.min=f.min;if(f.max!==undefined)input.max=f.max;if(f.step!==undefined)input.step=f.step;input.required=!!f.required;if(f.value!==undefined)input.value=f.value;label.append(input);$('formFields').append(label)}
  if($('orderDialog').open)$('orderDialog').close();$('formDialog').showModal();
 }
 const materialOptions=()=>state.materials.map(m=>[m.id,m.sku+' · '+m.name+' ['+m.unit+']']);
 const supplierOptions=()=>state.suppliers.map(s=>[s.id,s.name]);
 function requestForm(m=null,proposal=false){
  if(!state.materials.length){$('message').textContent='Zuerst einen Artikel im Materiallager anlegen.';return}
  form('Material anfordern',[field('material_id','Lagerartikel',{options:proposal&&m?[[m.id,m.sku+' · '+m.name+' ['+m.unit+']']]:materialOptions(),value:m?.id,required:true,wide:true}),field('quantity','Menge in Lagereinheit',{type:'number',min:'0.001',step:'0.001',required:true,value:proposal?String(needed(m)/1000):''}),field('note','Anmerkung (optional)',{type:'textarea',maxLength:300,wide:true})],async d=>api(P+'/orders','POST',{...d,source:proposal&&d.material_id===m?.id?'proposal':'manual'}),{hint:'Eine Anforderung wird erst durch den Administrator freigegeben.',submit:'Anfordern'});
 }
 function supplierForm(s=null){form(s?'Lieferant bearbeiten':'Lieferant anlegen',[field('name','Lieferantenname',{required:true,maxLength:120,value:s?.name,wide:true}),field('contact','Kontaktperson',{maxLength:100,value:s?.contact}),field('customer_no','Kundennummer',{maxLength:80,value:s?.customer_no}),field('email','E-Mail',{type:'email',maxLength:160,value:s?.email}),field('phone','Telefon',{maxLength:80,value:s?.phone}),field('notes','Notizen',{type:'textarea',wide:true,maxLength:400,value:s?.notes})],d=>api(P+'/suppliers'+(s?'/'+s.id:''),s?'PUT':'POST',{...d,revision:s?.revision}));}
 function offerForm(o=null){
  if(!state.materials.length||!state.suppliers.length){$('message').textContent='Zuerst Lagerartikel und Lieferant anlegen.';return}
  const fields=o?[]:[field('supplier_id','Lieferant',{options:supplierOptions(),required:true}),field('material_id','Lagerartikel',{options:materialOptions(),required:true})];
  fields.push(field('supplier_sku','Lieferantenartikelnummer',{required:true,maxLength:100,value:o?.supplier_sku,wide:true}),field('price','Netto-Einkaufspreis in EUR',{type:'number',min:'0',step:'0.01',max:'10000000',required:true,value:o?String(o.price_cents/100):''}),field('basis','Bezugsmenge in Lagereinheit',{type:'number',min:'0.001',step:'0.001',required:true,value:o?String(o.basis_milli/1000):'1'}));
  form(o?'Lieferantenartikel bearbeiten':'Lieferantenartikel anlegen',fields,d=>api(P+'/offers'+(o?'/'+o.id:''),o?'PUT':'POST',{...d,revision:o?.revision}),{hint:'Beispiel: 85,00 EUR pro 1.000 Bogen. Die Bezugsmenge richtet sich nach der Einheit des Lagerartikels.'});
 }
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
   if(o.status==='approved')$('orderActions').append(btn('Als bestellt markieren',()=>transition(o,'order'),'btn primary'));
   if(['ordered','partial'].includes(o.status))$('orderActions').append(btn('Wareneingang',()=>transition(o,'receipt'),'btn primary'));
   if(['approved','ordered'].includes(o.status)&&!o.received_milli)$('orderActions').append(btn('Stornieren',()=>transition(o,'cancel'),'btn danger-btn'));
  }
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
