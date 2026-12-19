import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../src/index.js';
import publicDemo from '../src/preview-public.js';
import {purchaseHtml} from '../src/purchase-ui.js';
import {productionPreview21Html} from '../src/production-preview-21.js';
const P='/api/v2/purchases',M='/api/v2/materials';
const material={sku:'PAP-01',name:'Papier',category:'Papier',location:'A',unit:'Bogen',minimum:'1000'};
const supplier={name:'Muster Papierhandel',contact:'Einkauf',email:'orders@example.test',customer_no:'TEST-01',address:'Musterweg 1\n00000 Musterstadt'};
function req(path,method='GET',data,protect=true){return new Request('https://isolated.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json',...(protect?{'X-Requested-With':'PrintPilotMini'}:{})},body:data===undefined?undefined:JSON.stringify(data)})}
function openDb(){
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
 for(const name of ['0001_initial','0002_preview21','0003_job_comments','0004_materials','0005_material_details','0006_purchasing','0007_purchase_groups'])sql.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
 for(const [role,initials] of [['admin','AW'],['user','MW'],['display','TV']])sql.prepare('INSERT INTO users(email,role,initials) VALUES(?,?,?)').run(role+'@example.test',role,initials);
 const db={prepare(source){let params=[];const stmt=sql.prepare(source);return {bind(...args){params=args;return this},async first(){return stmt.get(...params)||null},async all(){return {results:stmt.all(...params)}},async run(){return {meta:{changes:Number(stmt.run(...params).changes)}}}}},async batch(stmts){sql.exec('BEGIN');try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}}};
 return {sql,db,async call(path=P,method='GET',data,role='admin',protect=true){const context=role?{access:{getIdentity:async()=>({email:role+'@example.test'})}}:{};const res=await worker.fetch(req(path,method,data,protect),{DB:db},context);return {status:res.status,...await res.json()}}};
}
async function seed(s){
 const m=await s.call(M,'POST',material);assert.equal(m.status,201,JSON.stringify(m));
 const sp=await s.call(P+'/suppliers','POST',supplier);assert.equal(sp.status,201,JSON.stringify(sp));
 const of=await s.call(P+'/offers','POST',{material_id:m.material.id,supplier_id:sp.supplier.id,supplier_sku:'SUP-PAP',price:'85.50',basis:'1000'});assert.equal(of.status,201,JSON.stringify(of));return {m:m.material,s:sp.supplier,offer:of.offer};
}
async function request(s,m,quantity='500',source='manual',role='user'){
 const r=await s.call(P+'/orders','POST',{material_id:m.id,quantity,source,note:'Musteranforderung'},role);assert.equal(r.status,201,JSON.stringify(r));return r.order;
}
async function makeOrdered(s){
 const {m,offer}=await seed(s),o=await request(s,m);const path=P+'/orders/'+o.id;
 const a=await s.call(path+'/approve','POST',{revision:o.revision,offer_id:offer.id,offerRevision:offer.revision});assert.equal(a.status,200,JSON.stringify(a));
 const r=await s.call(path+'/order','POST',{revision:a.order.revision});assert.equal(r.status,200,JSON.stringify(r));return {m,offer,o:r.order,path};
}
test('purchases authenticate and enforce roles, JSON protection and read-only display',async()=>{
 const s=openDb();try{
  assert.equal((await s.call(P,'GET',undefined,null)).status,403);
  assert.equal((await s.call(P,'GET',undefined,'display')).status,200);
  assert.equal((await s.call(P+'/suppliers','POST',supplier,'user')).status,403);
  assert.equal((await s.call(P+'/suppliers','POST',supplier,'admin',false)).status,415);
  const {m,offer:of}=await seed(s);
  for(const role of ['user','display']){const d=await s.call(P,'GET',undefined,role);assert.equal(d.offers[0].price_cents,undefined);assert.equal(d.suppliers[0].email,undefined)}
  assert.equal((await s.call(P+'/orders','POST',{material_id:m.id,quantity:'100'},'display')).status,403);
  const o=await request(s,m);
  assert.equal((await s.call(P+'/orders/'+o.id+'/approve','POST',{revision:1,offer_id:of.id,offerRevision:1},'user')).status,403);
 }finally{s.sql.close()}
});
test('suppliers and supplier articles persist price per quantity and reject duplicates, invalid or stale changes',async()=>{
 const s=openDb();try{
  const {m,s:sp,offer:o}=await seed(s);assert.equal(o.price_cents,8550);assert.equal(o.basis_milli,1000000);
  assert.equal((await s.call(P+'/suppliers','POST',{name:sp.name.toLowerCase()})).status,409);
  assert.equal((await s.call(P+'/offers','POST',{material_id:m.id,supplier_id:sp.id,supplier_sku:'X',price:'2.20',basis:'1'})).status,409);
  for(const p of [{price:'-1'},{price:'1.234'},{basis:'1.2'},{basis:'0'},{supplier_sku:''}])assert.equal((await s.call(P+'/offers/'+o.id,'PUT',{supplier_sku:'X',price:'1.00',basis:'1',revision:1,...p})).status,422);
  const edit=await s.call(P+'/offers/'+o.id,'PUT',{supplier_sku:'NEW',price:'90',basis:'1000',revision:1});assert.equal(edit.status,200);assert.equal(edit.offer.price_cents,9000);
  assert.equal((await s.call(P+'/offers/'+o.id,'PUT',{supplier_sku:'X',price:'1',basis:'1',revision:1})).status,409);
  // Pricing depends on unit: even an empty item with an offer cannot be changed to another unit.
  assert.equal((await s.call(M+'/'+m.id,'PUT',{...material,unit:'kg',revision:m.revision})).status,409);
 }finally{s.sql.close()}
});
test('proposals subtract open requests and block duplicate/oversized automatic requests; rejection reopens shortage',async()=>{
 const s=openDb();try{
  const {m}=await seed(s),r=await request(s,m,'700','proposal');let v=await s.call(P);
  assert.equal(v.materials[0].pending_milli,700000);
  assert.equal((await s.call(P+'/orders','POST',{material_id:m.id,quantity:'400',source:'proposal'},'user')).status,409);
  const next=await request(s,m,'300','proposal');assert.equal((await s.call(P)).materials[0].pending_milli,1000000);
  assert.equal((await s.call(P+'/orders/'+r.id+'/reject','POST',{revision:1,note:'Kein Bedarf'})).status,200);
  v=await s.call(P);assert.equal(v.materials[0].pending_milli,300000);
  assert.equal((await s.call(P+'/orders/'+next.id+'/reject','POST',{revision:1,note:''})).status,422);
 }finally{s.sql.close()}
});
test('approval snapshots supplier pricing; order and partial/full receipt update the existing material ledger atomically',async()=>{
 const s=openDb();try{
  const {m,offer,o,path}=await makeOrdered(s);
  assert.equal(o.status,'ordered');assert.equal(o.price_cents,8550);assert.equal(o.basis_milli,1000000);
  const newPrice=await s.call(P+'/offers/'+offer.id,'PUT',{supplier_sku:'NEW',price:'100',basis:'1000',revision:1});assert.equal(newPrice.status,200);
  assert.equal((await s.call(P)).orders[0].price_cents,8550);
  assert.equal((await s.call(path+'/receipt','POST',{revision:o.revision,quantity:'100',reference:'LS-1'},'user')).status,403);
  const r=await s.call(path+'/receipt','POST',{revision:o.revision,quantity:'200',reference:'LS-1',note:'Teil 1'});
  assert.equal(r.status,201,JSON.stringify(r));assert.equal(r.order.status,'partial');assert.equal(r.order.received_milli,200000);
  assert.equal((await s.call(M+'/'+m.id)).material.stock_milli,200000);
  let ledger=await s.call(M+'/'+m.id+'/movements');assert.equal(ledger.movements.length,1);assert.equal(ledger.movements[0].quantity_milli,200000);assert.match(ledger.movements[0].reference,/LS-1/);
  assert.equal((await s.call(path+'/receipt','POST',{revision:o.revision,quantity:'200',reference:'LS-1'})).status,409);
  assert.equal((await s.call(path+'/receipt','POST',{revision:r.order.revision,quantity:'301',reference:'LS-2'})).status,409);
  assert.equal((await s.call(path+'/receipt','POST',{revision:r.order.revision,quantity:'100',reference:'ls-1'})).status,409);
  assert.equal((await s.call(path+'/receipt','POST',{revision:r.order.revision,quantity:'300',reference:''})).status,422);
  const r2=await s.call(path+'/receipt','POST',{revision:r.order.revision,quantity:'300',reference:'LS-2'});assert.equal(r2.status,201,JSON.stringify(r2));assert.equal(r2.order.status,'received');
  const current=(await s.call(M+'/'+m.id)).material;assert.equal(current.stock_milli,500000);assert.equal(current.revision,3);assert.equal((await s.call(P)).materials[0].pending_milli,0);
  ledger=await s.call(M+'/'+m.id+'/movements');assert.equal(ledger.movements.length,2);
  const hist=await s.call(path+'/history');assert.equal(hist.events.length,5);assert.equal(hist.receipts.length,2);assert.equal(hist.receipts[0].actor_initials,'AW');
  assert.equal((await s.call(path+'/receipt','POST',{revision:r2.order.revision,quantity:'1',reference:'LS-3'})).status,409);
  assert.throws(()=>s.sql.exec('DELETE FROM purchase_receipts'));
 }finally{s.sql.close()}
});
test('stale offer approval, wrong article offer, invalid status transition and cancel are protected',async()=>{
 const s=openDb();try{
  const {m,offer}=await seed(s),o=await request(s,m),path=P+'/orders/'+o.id;
  assert.equal((await s.call(path+'/order','POST',{revision:1})).status,409);
  assert.equal((await s.call(path+'/receipt','POST',{revision:1,quantity:'1',reference:'LS'})).status,409);
  assert.equal((await s.call(path+'/approve','POST',{revision:1,offer_id:offer.id,offerRevision:99})).status,409);
  const a=await s.call(path+'/approve','POST',{revision:1,offer_id:offer.id,offerRevision:1});assert.equal(a.status,200);
  assert.equal((await s.call(path+'/cancel','POST',{revision:2,note:''})).status,422);
  assert.equal((await s.call(path+'/cancel','POST',{revision:2,note:'Nicht mehr benötigt'})).status,200);
  assert.equal((await s.call(P)).materials[0].pending_milli,0);
 }finally{s.sql.close()}
});
test('invalid direct receipt is rejected without changing material or order',async()=>{
 const s=openDb();try{
  const {m,o}=await makeOrdered(s);
  assert.throws(()=>s.sql.prepare('INSERT INTO purchase_receipts(id,order_id,quantity_milli,reference,actor,actor_initials) VALUES(?,?,?,?,?,?)').run('bad',o.id,501000,'LS','x','XX'));
  assert.equal((await s.call(M+'/'+m.id)).material.stock_milli,0);assert.equal(s.sql.prepare('SELECT COUNT(*) n FROM purchase_receipts').get().n,0);
 }finally{s.sql.close()}
});
test('public purchasing preview is DB-less, has demo markers and links, no API or writes',async()=>{
 const res=await publicDemo.fetch(req('/purchases'));assert.equal(res.status,200);assert.match(res.headers.get('content-security-policy'),/connect-src 'none'/);
 const h=await res.text();for(const marker of ['ÖFFENTLICHE DESIGNVORSCHAU','const DEMO=true','Bestellwesen','Material anfordern','Muster Papierhandel','Wareneingang'])assert.ok(h.includes(marker),marker);
 assert.doesNotThrow(()=>new Function(h.split('<script>')[1].split('</script>')[0]));assert.doesNotMatch(purchaseHtml(false),/\b__name\(/);
 assert.equal((await publicDemo.fetch(req(P))).status,404);assert.equal((await publicDemo.fetch(req('/purchases','POST',{}))).status,405);assert.match(productionPreview21Html,/href="\/purchases"/);
});

async function approved(s,m,offer,qty='100'){
 const o=await request(s,m,qty);
 const a=await s.call(P+'/orders/'+o.id+'/approve','POST',{revision:o.revision,offer_id:offer.id,offerRevision:offer.revision});
 assert.equal(a.status,200,JSON.stringify(a));return a.order;
}
async function groupFixture(s){
 const {m,s:sp,offer}=await seed(s);
 const second=await s.call(M,'POST',{...material,sku:'PAP-02',name:'Karton',minimum:'400',manufacturer:'Musterhersteller',format:'SRA3',grammage:'300'});assert.equal(second.status,201);
 const offer2=await s.call(P+'/offers','POST',{material_id:second.material.id,supplier_id:sp.id,supplier_sku:'SUP-KART',price:'12.34',basis:'100'});assert.equal(offer2.status,201);
 const a=await approved(s,m,offer,'500'),b=await approved(s,second.material,offer2.offer,'300');
 return {m,m2:second.material,sp,offer,a,b,data:{supplier_id:sp.id,supplierRevision:sp.revision,lines:[a,b].map(({id,revision})=>({id,revision})),note:'Anlieferung Muster',delivery_address:'Muster-Druckerei\nMusterweg 9'}};
}
test('group creation is atomic, snapshots supplier and material details and preserves pending quantities',async()=>{
 const s=openDb();try{
  const {m,m2,sp,offer,a,b,data}=await groupFixture(s);
  for(const role of ['user','display'])assert.equal((await s.call(P+'/groups','POST',data,role)).status,403);
  assert.equal((await s.call(P+'/groups','POST',data,'admin',false)).status,415);
  for(const lines of [[data.lines[0]],[data.lines[0],data.lines[0]],Array(31).fill(data.lines[0])])assert.equal((await s.call(P+'/groups','POST',{...data,lines})).status,422);
  assert.equal((await s.call(P+'/groups','POST',{...data,supplierRevision:0})).status,409);
  const stale={...data,lines:[data.lines[0],{...data.lines[1],revision:99}]};
  assert.equal((await s.call(P+'/groups','POST',stale)).status,409);
  let snapshot=await s.call(P);assert.equal(snapshot.groups.length,0);assert.ok(snapshot.orders.every(o=>o.group_id===null&&o.revision===2));
  const result=await s.call(P+'/groups','POST',data);assert.equal(result.status,201,JSON.stringify(result));const g=result.group;
  assert.equal(g.status,'approved');assert.equal(g.customer_no,'TEST-01');assert.match(g.address,/Musterweg 1/);assert.match(g.delivery_address,/Musterweg 9/);assert.match(g.group_no,/^SB-/);
  snapshot=await s.call(P);assert.equal(snapshot.groups.length,1);assert.equal(snapshot.orders.length,2);
  assert.equal(snapshot.materials.find(x=>x.id===m.id).pending_milli,500000);assert.equal(snapshot.materials.find(x=>x.id===m2.id).pending_milli,300000);
  const first=snapshot.orders.find(o=>o.id===a.id),second=snapshot.orders.find(o=>o.id===b.id);
  assert.equal(first.group_id,g.id);assert.equal(first.group_position,1);assert.equal(first.revision,3);assert.equal(first.document_name,'Papier');assert.equal(second.group_position,2);assert.match(second.document_detail,/300 g\/m²/);assert.match(second.document_detail,/SRA3/);
  assert.equal((await s.call(P+'/groups','POST',data)).status,409);
  assert.equal((await s.call(P+'/suppliers/'+sp.id,'PUT',{name:'Neuer Name',revision:sp.revision,customer_no:'NEU',address:'Neue Anschrift'})).status,200);
  assert.equal((await s.call(P+'/offers/'+offer.id,'PUT',{supplier_sku:'ANDERS',price:'99',basis:'1000',revision:offer.revision})).status,200);
  assert.equal((await s.call(M+'/'+m.id,'PUT',{...material,name:'Neuer Artikelname',revision:m.revision})).status,200);
  snapshot=await s.call(P);assert.equal(snapshot.groups[0].supplier_name,'Muster Papierhandel');assert.equal(snapshot.groups[0].customer_no,'TEST-01');assert.match(snapshot.groups[0].address,/Musterweg 1/);
  assert.equal(snapshot.orders.find(o=>o.id===a.id).price_cents,8550);assert.equal(snapshot.orders.find(o=>o.id===a.id).document_name,'Papier');
  for(const role of ['user','display']){
   const view=await s.call(P,'GET',undefined,role);assert.equal(view.groups[0].customer_no,undefined);assert.equal(view.groups[0].email,undefined);assert.equal(view.groups[0].address,undefined);assert.equal(view.groups[0].delivery_address,undefined);assert.equal(view.groups[0].note,undefined);assert.equal(view.groups[0].selection_json,undefined);assert.equal(view.orders[0].price_cents,undefined);
  }
  assert.throws(()=>s.sql.prepare('UPDATE purchase_group_lines SET material_name=? WHERE group_id=?').run('changed',g.id));
  assert.throws(()=>s.sql.prepare('UPDATE purchase_orders SET price_cents=? WHERE id=?').run(1,a.id));
 }finally{s.sql.close()}
});
test('mixed-supplier or requested positions cannot be bundled; no partial mutation on failure',async()=>{
 const s=openDb();try{
  const {m,a,b,data}=await groupFixture(s);
  const other=await s.call(P+'/suppliers','POST',{name:'Anderer Musterlieferant'});
  const o=await s.call(P+'/offers','POST',{material_id:m.id,supplier_id:other.supplier.id,supplier_sku:'OTHER',price:'1',basis:'1'});
  const foreign=await approved(s,m,o.offer),requested=await request(s,m);
  for(const wrong of [foreign,requested]){
   assert.equal((await s.call(P+'/groups','POST',{...data,lines:[{id:a.id,revision:a.revision},{id:wrong.id,revision:wrong.revision}]})).status,409);
   assert.equal((await s.call(P)).groups.length,0);
   assert.equal(s.sql.prepare('SELECT COUNT(*) n FROM purchase_group_lines').get().n,0);
   assert.equal(s.sql.prepare('SELECT revision FROM purchase_orders WHERE id=?').get(a.id).revision,a.revision);
  }
  assert.equal((await s.call(P+'/groups','POST',data)).status,201);
 }finally{s.sql.close()}
});
test('group ordering updates every position atomically; per-position receipts retain unique ledger and prevent premature cancel',async()=>{
 const s=openDb();try{
  const {m,m2,a,b,data}=await groupFixture(s),g=(await s.call(P+'/groups','POST',data)).group;
  let view=await s.call(P),first=view.orders.find(o=>o.id===a.id),second=view.orders.find(o=>o.id===b.id);
  assert.equal((await s.call(P+'/orders/'+a.id+'/order','POST',{revision:first.revision})).status,409);
  assert.equal((await s.call(P+'/orders/'+a.id+'/cancel','POST',{revision:first.revision,note:'Nein'})).status,409);
  assert.equal((await s.call(P+'/groups/'+g.id+'/order','POST',{revision:1},'user')).status,403);
  assert.equal((await s.call(P+'/groups/'+g.id+'/order','POST',{revision:99})).status,409);
  const ordered=await s.call(P+'/groups/'+g.id+'/order','POST',{revision:1});assert.equal(ordered.status,200,JSON.stringify(ordered));
  view=await s.call(P);first=view.orders.find(o=>o.id===a.id);second=view.orders.find(o=>o.id===b.id);
  assert.equal(first.status,'ordered');assert.equal(second.status,'ordered');
  const r=await s.call(P+'/orders/'+a.id+'/receipt','POST',{revision:first.revision,quantity:'100',reference:'LS-SB-1'});
  assert.equal(r.status,201,JSON.stringify(r));assert.equal(r.order.status,'partial');
  assert.equal((await s.call(P+'/groups/'+g.id+'/cancel','POST',{revision:2,note:'Nicht möglich'})).status,409);
  assert.equal((await s.call(P+'/orders/'+b.id+'/cancel','POST',{revision:second.revision,note:'Nicht möglich'})).status,409);
  // One delivery note can cover separate positions, but may not be booked twice to the same line.
  const r2=await s.call(P+'/orders/'+b.id+'/receipt','POST',{revision:second.revision,quantity:'300',reference:'LS-SB-1'});
  assert.equal(r2.status,201);assert.equal(r2.order.status,'received');
  assert.equal((await s.call(P+'/orders/'+a.id+'/receipt','POST',{revision:r.order.revision,quantity:'100',reference:'ls-sb-1'})).status,409);
  assert.equal((await s.call(P+'/orders/'+a.id+'/receipt','POST',{revision:r.order.revision,quantity:'400',reference:'LS-SB-2'})).status,201);
  assert.equal((await s.call(M+'/'+m.id)).material.stock_milli,500000);assert.equal((await s.call(M+'/'+m2.id)).material.stock_milli,300000);
  view=await s.call(P);assert.ok(view.orders.every(o=>o.status==='received'));assert.ok(view.materials.every(m=>m.pending_milli===0));
  const h=await s.call(P+'/orders/'+a.id+'/history');assert.ok(h.events.some(e=>e.action==='group_order'&&e.note.includes(g.group_no)));
 }finally{s.sql.close()}
});
test('whole group cancellation releases all demand and preserves history; no reuse of cancelled group lines',async()=>{
 const s=openDb();try{
  const {data,a}=await groupFixture(s),g=(await s.call(P+'/groups','POST',data)).group;
  assert.equal((await s.call(P+'/groups/'+g.id+'/cancel','POST',{revision:1,note:''})).status,422);
  assert.equal((await s.call(P+'/groups/'+g.id+'/cancel','POST',{revision:1,note:'Nicht benötigt'})).status,200);
  const v=await s.call(P);assert.ok(v.orders.every(o=>o.status==='cancelled'));assert.ok(v.materials.every(m=>m.pending_milli===0));
  assert.equal(v.groups[0].status,'cancelled');assert.equal(v.groups[0].change_note,'Nicht benötigt');
  assert.equal((await s.call(P+'/groups/'+g.id+'/order','POST',{revision:2})).status,409);
  assert.equal((await s.call(P+'/groups','POST',data)).status,409);
  assert.ok((await s.call(P+'/orders/'+a.id+'/history')).events.some(e=>e.action==='group_cancel'));
 }finally{s.sql.close()}
});
test('print view is an A4 document with demo watermark, exact-cent price calculation and no external submission',async()=>{
 const h=purchaseHtml(true);for(const marker of ['Sammelbestellungen','Sammelbestellung erstellen','Drucken / als PDF speichern','@media print','size:A4','MUSTERDOKUMENT','Netto-Gesamtbetrag','window.print()','Bestellhinweis'])assert.ok(h.includes(marker),marker);
 assert.doesNotThrow(()=>new Function(h.split('<script>')[1].split('</script>')[0]));
 // Check exact shared document arithmetic directly from its static browser source.
 const expression=h.match(/const lineCents=o=>([^;]+);/)[1];
 const cents=new Function('o','return '+expression);assert.equal(cents({quantity_milli:500000,price_cents:8550,basis_milli:1000000}),4275n);
 assert.equal(cents({quantity_milli:1000,price_cents:1,basis_milli:2000}),1n);assert.equal(cents({quantity_milli:1000000000000,price_cents:1000000000,basis_milli:1}),1000000000000000000000n);
 assert.equal((await publicDemo.fetch(req(P+'/groups','POST',{}))).status,404);
});
test('0007 is additive on a populated 0006 schema and preserves existing receipts, material balances and order history',()=>{
 const sql=new DatabaseSync(':memory:');try{
  sql.exec('PRAGMA foreign_keys=ON');
  for(const name of ['0001_initial','0002_preview21','0003_job_comments','0004_materials','0005_material_details','0006_purchasing'])sql.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
  sql.exec("INSERT INTO materials(id,sku,name,category,location,unit,minimum_milli,updated_by) VALUES('m','P-1','Papier','Papier','Regal','Bogen',200000,'admin@example.test')");
  sql.exec("INSERT INTO purchase_suppliers(id,name,customer_no) VALUES('s','Lieferant','ALT')");
  sql.exec("INSERT INTO purchase_offers(id,supplier_id,material_id,supplier_sku,price_cents,basis_milli) VALUES('f','s','m','L-1',1010,100000)");
  sql.exec("INSERT INTO purchase_orders(id,order_no,material_id,unit,quantity_milli,status,requested_by,requested_initials,supplier_id,offer_id,supplier_name,supplier_sku,price_cents,basis_milli) VALUES('o','ALT-1','m','Bogen',200000,'ordered','admin@example.test','AW','s','f','Lieferant','L-1',1010,100000)");
  sql.exec("INSERT INTO purchase_receipts(id,order_id,quantity_milli,reference,actor,actor_initials) VALUES('r','o',100000,'LS-ALT','admin@example.test','AW')");
  const tables=['materials','material_movements','purchase_orders','purchase_offers','purchase_events','purchase_receipts'];
  const before=tables.map(t=>sql.prepare('SELECT * FROM '+t).all());
  sql.exec(readFileSync(new URL('../migrations/0007_purchase_groups.sql',import.meta.url),'utf8'));
  assert.deepEqual(tables.map(t=>sql.prepare('SELECT * FROM '+t).all()),before);
  assert.equal(sql.prepare("SELECT customer_no,address FROM purchase_suppliers WHERE id='s'").get().customer_no,'ALT');
  assert.equal(sql.prepare("SELECT address FROM purchase_suppliers WHERE id='s'").get().address,'');
  assert.equal(sql.prepare('SELECT count(*) n FROM purchase_groups').get().n,0);
 }finally{sql.close()}
});
test('a placed group may be cancelled as a whole before its first receipt',async()=>{
 const s=openDb();try{
  const {data}=await groupFixture(s),g=(await s.call(P+'/groups','POST',data)).group;
  assert.equal((await s.call(P+'/groups/'+g.id+'/order','POST',{revision:1})).status,200);
  assert.equal((await s.call(P+'/groups/'+g.id+'/cancel','POST',{revision:2,note:'Musterstorno'})).status,200);
  const v=await s.call(P);assert.ok(v.orders.every(o=>o.status==='cancelled'));assert.ok(v.materials.every(m=>m.pending_milli===0));
 }finally{s.sql.close()}
});
