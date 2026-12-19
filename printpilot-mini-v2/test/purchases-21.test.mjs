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
const supplier={name:'Muster Papierhandel',contact:'Einkauf',email:'orders@example.test',customer_no:'TEST-01'};
function req(path,method='GET',data,protect=true){return new Request('https://isolated.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json',...(protect?{'X-Requested-With':'PrintPilotMini'}:{})},body:data===undefined?undefined:JSON.stringify(data)})}
function openDb(){
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
 for(const name of ['0001_initial','0002_preview21','0003_job_comments','0004_materials','0005_material_details','0006_purchasing'])sql.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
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
