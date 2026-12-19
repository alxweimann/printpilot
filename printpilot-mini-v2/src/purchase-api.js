import {cleanText,toMilli,MAX_MILLI} from './material-model.js';
const P='/api/v2/purchases',open="('requested','approved','ordered','partial')";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const fail=(status,error)=>json({error},status);
const idOK=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const get=(db,table,id)=>db.prepare('SELECT * FROM '+table+' WHERE id=?').bind(id).first();
const event=(db,o,action,status,note,u)=>db.prepare('INSERT INTO purchase_events(order_id,action,status,note,actor,actor_initials) SELECT ?,?,?,?,?,? WHERE changes()=1').bind(o,action,status,note,u.email,u.initials);
const audit=(db,action,id,data,u)=>db.prepare("INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,after_json) SELECT ?,?,?,?,?,? WHERE changes()=1").bind(crypto.randomUUID(),u.email,action,'purchase',id,JSON.stringify(data));
function supplier(data){
 const name=cleanText(data.name,120),contact=cleanText(data.contact??'',100,false),email=cleanText(data.email??'',160,false),phone=cleanText(data.phone??'',80,false),customer_no=cleanText(data.customer_no??'',80,false),notes=cleanText(data.notes??'',400,false,true);
 if(!name||[contact,email,phone,customer_no,notes].some(x=>x===null)||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return null;
 return {name,contact,email,phone,customer_no,notes};
}
function cents(value){
 if(typeof value!=='string'&&typeof value!=='number')return null;
 const s=String(value).trim();if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(s))return null;
 const [w,f='']=s.split('.'),n=Number(w)*100+Number(f.padEnd(2,'0'));return n<=1000000000?n:null;
}
function offer(data,unit){
 const supplier_sku=cleanText(data.supplier_sku,100),price_cents=cents(data.price),basis_milli=toMilli(data.basis,unit);
 if(!supplier_sku||price_cents===null||basis_milli===null||basis_milli===0)return null;
 return {supplier_sku,price_cents,basis_milli};
}
function orderPublic(o,role){
 const {requested_by,...rest}=o;
 if(role!=='admin'){delete rest.price_cents;delete rest.basis_milli}
 return rest;
}
export async function purchaseApi(req,db,u,readBody){
 const url=new URL(req.url),path=url.pathname,method=req.method,admin=u.role==='admin';
 if(path===P&&method==='GET'){
  const [materials,suppliers,offers,orders]=await Promise.all([
   db.prepare(`SELECT m.id,m.sku,m.name,m.category,m.unit,m.stock_milli,m.minimum_milli,COALESCE((SELECT SUM(o.quantity_milli-o.received_milli) FROM purchase_orders o WHERE o.material_id=m.id AND o.status IN ${open}),0) AS pending_milli FROM materials m ORDER BY m.name COLLATE NOCASE LIMIT 2001`).all(),
   db.prepare('SELECT * FROM purchase_suppliers ORDER BY name COLLATE NOCASE LIMIT 1001').all(),
   db.prepare('SELECT * FROM purchase_offers LIMIT 5001').all(),
   db.prepare('SELECT * FROM purchase_orders ORDER BY created_at DESC,id DESC LIMIT 2001').all()
  ]);
  if(materials.results.length>2000||suppliers.results.length>1000||offers.results.length>5000||orders.results.length>2000)return fail(409,'Bestellübersicht benötigt Paginierung – keine unvollständige Anzeige');
  return json({materials:materials.results,suppliers:suppliers.results.map(s=>admin?s:({id:s.id,name:s.name})),offers:offers.results.map(o=>admin?o:({id:o.id,supplier_id:o.supplier_id,material_id:o.material_id,supplier_sku:o.supplier_sku})),orders:orders.results.map(o=>orderPublic(o,u.role))});
 }
 const sup=path.match(/^\/api\/v2\/purchases\/suppliers(?:\/([^/]+))?$/);
 if(sup&&((!sup[1]&&method==='POST')||(sup[1]&&method==='PUT'))){
  if(!admin)return fail(403,'Nur Administratoren verwalten Lieferanten');
  const data=await readBody(req),s=supplier(data);if(!s)return fail(422,'Lieferantendaten ungültig');
  const id=sup[1]||crypto.randomUUID();
  if(sup[1]&&!idOK(id))return fail(404,'Lieferant nicht gefunden');
  if(sup[1]&&!Number.isSafeInteger(data.revision))return fail(422,'Revision erforderlich');
  const statement=sup[1]?db.prepare('UPDATE OR IGNORE purchase_suppliers SET name=?,contact=?,email=?,phone=?,customer_no=?,notes=?,revision=revision+1 WHERE id=? AND revision=?').bind(s.name,s.contact,s.email,s.phone,s.customer_no,s.notes,id,data.revision):db.prepare('INSERT OR IGNORE INTO purchase_suppliers(id,name,contact,email,phone,customer_no,notes) VALUES(?,?,?,?,?,?,?)').bind(id,s.name,s.contact,s.email,s.phone,s.customer_no,s.notes);
  const r=await db.batch([statement,audit(db,sup[1]?'supplier-edit':'supplier-create',id,s,u)]);
  if(r[0].meta?.changes!==1)return fail(409,'Lieferantenname vergeben oder Daten zwischenzeitlich geändert');
  return json({supplier:await get(db,'purchase_suppliers',id)},sup[1]?200:201);
 }
 const off=path.match(/^\/api\/v2\/purchases\/offers(?:\/([^/]+))?$/);
 if(off&&((!off[1]&&method==='POST')||(off[1]&&method==='PUT'))){
  if(!admin)return fail(403,'Nur Administratoren verwalten Lieferantenartikel');
  const data=await readBody(req),id=off[1]||crypto.randomUUID();
  const previous=off[1]&&idOK(id)?await get(db,'purchase_offers',id):null;
  if(off[1]&&!previous)return fail(404,'Lieferantenartikel nicht gefunden');
  if(previous&&!Number.isSafeInteger(data.revision))return fail(422,'Revision erforderlich');
  const sid=previous?.supplier_id||data.supplier_id,mid=previous?.material_id||data.material_id;
  if(!idOK(sid)||!idOK(mid))return fail(422,'Lieferant und Lagerartikel erforderlich');
  const [s,m]=await Promise.all([get(db,'purchase_suppliers',sid),get(db,'materials',mid)]);
  if(!s||!m)return fail(404,'Lieferant oder Lagerartikel nicht gefunden');
  const o=offer(data,m.unit);if(!o)return fail(422,'Artikelnummer, Einkaufspreis oder Bezugsmenge ungültig');
  const statement=previous?db.prepare('UPDATE purchase_offers SET supplier_sku=?,price_cents=?,basis_milli=?,revision=revision+1 WHERE id=? AND revision=? AND EXISTS(SELECT 1 FROM materials WHERE id=? AND unit=?)').bind(o.supplier_sku,o.price_cents,o.basis_milli,id,data.revision,mid,m.unit):db.prepare('INSERT OR IGNORE INTO purchase_offers(id,supplier_id,material_id,supplier_sku,price_cents,basis_milli) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM materials WHERE id=? AND unit=?)').bind(id,sid,mid,o.supplier_sku,o.price_cents,o.basis_milli,mid,m.unit);
  const r=await db.batch([statement,audit(db,previous?'offer-edit':'offer-create',id,o,u)]);
  if(r[0].meta?.changes!==1)return fail(409,'Lieferantenartikel existiert oder wurde zwischenzeitlich geändert');
  return json({offer:await get(db,'purchase_offers',id)},previous?200:201);
 }
 if(path===P+'/orders'&&method==='POST'){
  if(!['admin','user'].includes(u.role))return fail(403,'Nur Mitarbeiter dürfen Material anfordern');
  const data=await readBody(req),mid=data.material_id,source=data.source??'manual';
  if(!idOK(mid)||!['manual','proposal'].includes(source))return fail(422,'Lagerartikel ungültig');
  const m=await get(db,'materials',mid);if(!m)return fail(404,'Lagerartikel nicht gefunden');
  const amount=toMilli(data.quantity,m.unit),note=cleanText(data.note??'',300,false,true);
  if(!amount||note===null)return fail(422,'Menge oder Anmerkung ungültig');
  const id=crypto.randomUUID(),number='B-'+id.replaceAll('-','').slice(0,12).toUpperCase();
  // A proposal can cover only the remaining shortfall, excluding already open requests.
  const insert=db.prepare(`INSERT INTO purchase_orders(id,order_no,material_id,unit,quantity_milli,source,request_note,requested_by,requested_initials)
  SELECT ?,?,id,unit,?,?,?,?,? FROM materials m WHERE id=? AND unit=? AND (?='manual' OR ?<=MAX(0,minimum_milli-stock_milli-COALESCE((SELECT SUM(quantity_milli-received_milli) FROM purchase_orders WHERE material_id=m.id AND status IN ${open}),0)))`).bind(id,number,amount,source,note,u.email,u.initials,mid,m.unit,source,amount);
  const r=await db.batch([insert,event(db,id,'request','requested',note,u)]);
  if(r[0].meta?.changes!==1)return fail(409,'Bedarf bereits gedeckt oder Artikel geändert – bitte aktualisieren');
  return json({order:orderPublic(await get(db,'purchase_orders',id),u.role)},201);
 }
 const om=path.match(/^\/api\/v2\/purchases\/orders\/([^/]+)\/(history|approve|order|reject|cancel|receipt)$/);
 if(!om||!idOK(om[1]))return fail(404,'Nicht gefunden');
 const [,id,action]=om,o=await get(db,'purchase_orders',id);if(!o)return fail(404,'Bestellung nicht gefunden');
 if(action==='history'&&method==='GET'){
  const [events,receipts]=await Promise.all([db.prepare('SELECT seq,action,status,note,actor_initials,created_at FROM purchase_events WHERE order_id=? ORDER BY seq DESC LIMIT 501').bind(id).all(),db.prepare('SELECT quantity_milli,reference,note,actor_initials,created_at FROM purchase_receipts WHERE order_id=? ORDER BY created_at DESC LIMIT 501').bind(id).all()]);
  if(events.results.length>500||receipts.results.length>500)return fail(409,'Historie benötigt Paginierung');
  return json({events:events.results,receipts:receipts.results});
 }
 if(method!=='POST')return fail(405,'Methode nicht erlaubt');
 if(!admin)return fail(403,'Nur Administratoren dürfen Bestellstatus und Wareneingänge ändern');
 const d=await readBody(req);if(d.revision!==o.revision)return fail(409,'Bestellung zwischenzeitlich geändert – bitte aktualisieren');
 const note=cleanText(d.note??'',action==='receipt'?200:300,['reject','cancel'].includes(action),true);if(note===null)return fail(422,'Begründung oder Anmerkung ungültig');
 if(action==='receipt'){
  if(!['ordered','partial'].includes(o.status))return fail(409,'Nur offene Bestellungen können empfangen werden');
  const amount=toMilli(d.quantity,o.unit),reference=cleanText(d.reference,60);
  if(!amount||!reference)return fail(422,'Gültige Menge und Lieferschein/Beleg erforderlich');
  if(amount>o.quantity_milli-o.received_milli)return fail(409,'Menge überschreitet offenen Bestellbestand');
  if(await db.prepare('SELECT id FROM purchase_receipts WHERE order_id=? AND reference=? COLLATE NOCASE').bind(id,reference).first())return fail(409,'Dieser Lieferschein wurde für die Bestellung bereits gebucht');
  const receipt=crypto.randomUUID();
  const r=await db.prepare("INSERT OR IGNORE INTO purchase_receipts(id,order_id,quantity_milli,reference,note,actor,actor_initials) SELECT ?,o.id,?,?,?,?,? FROM purchase_orders o JOIN materials m ON m.id=o.material_id WHERE o.id=? AND o.revision=? AND o.status IN ('ordered','partial') AND o.unit=m.unit AND ?<=o.quantity_milli-o.received_milli AND m.stock_milli+?<=? RETURNING id").bind(receipt,amount,reference,note,u.email,u.initials,id,o.revision,amount,amount,MAX_MILLI).first();
  if(!r)return fail(409,'Bestellung, Bestand oder Beleg zwischenzeitlich geändert – bitte aktualisieren');
  return json({order:await get(db,'purchase_orders',id),receipt},201);
 }
 let status,statement;
 if(action==='approve'&&o.status==='requested'){
  if(!idOK(d.offer_id))return fail(422,'Lieferantenartikel auswählen');
  const selected=await db.prepare('SELECT o.*,s.name AS supplier_name FROM purchase_offers o JOIN purchase_suppliers s ON s.id=o.supplier_id WHERE o.id=? AND o.material_id=?').bind(d.offer_id,o.material_id).first();
  if(!selected||d.offerRevision!==selected.revision)return fail(409,'Lieferantenartikel oder Preis geändert – bitte aktualisieren');
  status='approved';
  statement=db.prepare("UPDATE purchase_orders SET status=?,supplier_id=?,offer_id=?,supplier_name=?,supplier_sku=?,price_cents=?,basis_milli=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND revision=? AND status='requested' AND EXISTS(SELECT 1 FROM purchase_offers WHERE id=? AND revision=?)").bind(status,selected.supplier_id,selected.id,selected.supplier_name,selected.supplier_sku,selected.price_cents,selected.basis_milli,id,o.revision,selected.id,selected.revision);
 }else{
  status=action==='order'&&o.status==='approved'?'ordered':action==='reject'&&o.status==='requested'?'rejected':action==='cancel'&&['approved','ordered'].includes(o.status)&&o.received_milli===0?'cancelled':null;
  if(!status)return fail(409,'Statuswechsel nicht möglich');
  statement=db.prepare('UPDATE purchase_orders SET status=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND revision=? AND status=?').bind(status,id,o.revision,o.status);
 }
 const r=await db.batch([statement,event(db,id,action,status,note,u)]);
 if(r[0].meta?.changes!==1)return fail(409,'Bestellung zwischenzeitlich geändert');
 return json({order:await get(db,'purchase_orders',id)});
}
