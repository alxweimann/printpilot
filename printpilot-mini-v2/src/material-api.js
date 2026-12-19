import {validateArticle,validateMovement,MAX_MILLI} from './material-model.js';
const columns='id,sku,name,category,location,unit,stock_milli,minimum_milli,revision,updated_at,manufacturer,format,grammage,notes';
const projection=columns+", EXISTS(SELECT 1 FROM material_movements WHERE material_id=materials.id) AS has_movements, (EXISTS(SELECT 1 FROM purchase_offers WHERE material_id=materials.id) OR EXISTS(SELECT 1 FROM purchase_orders WHERE material_id=materials.id AND status IN ('requested','approved','ordered','partial'))) AS has_purchases";
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}})}
function fail(status,error){return json({error},status)}
function getItem(db,id){return db.prepare('SELECT '+projection+' FROM materials WHERE id=?').bind(id).first()}
function audit(db,user,action,id,before,after){
 return db.prepare("INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json) SELECT ?,?,?,?,?,?,? WHERE changes()=1").bind(crypto.randomUUID(),user.email,action,'material',id,before?JSON.stringify(before):null,JSON.stringify(after));
}
export async function materialApi(request,db,user,readBody){
 const url=new URL(request.url),path=url.pathname,method=request.method;
 if(path==='/api/v2/materials'){
  if(method==='GET'){
   const {results=[]}=await db.prepare('SELECT '+projection+' FROM materials ORDER BY name COLLATE NOCASE,sku LIMIT 2001').all();
   if(results.length>2000)return fail(409,'Mehr als 2.000 Artikel – Paginierung erforderlich');
   return json({materials:results});
  }
  if(method!=='POST')return fail(405,'Methode nicht erlaubt');
  if(user.role!=='admin')return fail(403,'Nur Administratoren verwalten Artikelstammdaten');
  const data=await readBody(request),article=validateArticle(data);
  if(!article)return fail(422,'Artikelstammdaten oder Mindestbestand ungültig');
  const id=crypto.randomUUID(),a=article;
  const result=await db.batch([
   db.prepare('INSERT OR IGNORE INTO materials(id,sku,name,category,location,unit,minimum_milli,updated_by,manufacturer,format,grammage,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,a.sku,a.name,a.category,a.location,a.unit,a.minimum_milli,user.email,a.manufacturer,a.format,a.grammage,a.notes),
   audit(db,user,'material-create',id,null,a)
  ]);
  if(result[0].meta?.changes!==1)return fail(409,'Artikelnummer bereits vergeben');
  return json({material:await getItem(db,id)},201);
 }
 const match=path.match(/^\/api\/v2\/materials\/([^/]+)(\/movements)?$/);
 if(!match)return fail(404,'Nicht gefunden');
 const id=match[1];
 if(!/^[a-f0-9-]{36}$/.test(id))return fail(404,'Artikel nicht gefunden');
 const item=await getItem(db,id);
 if(!item)return fail(404,'Artikel nicht gefunden');
 if(!match[2]){
  if(method==='GET')return json({material:item});
  if(method!=='PUT')return fail(405,'Methode nicht erlaubt');
  if(user.role!=='admin')return fail(403,'Nur Administratoren verwalten Artikelstammdaten');
  const data=await readBody(request),a=validateArticle({...item,...data});
  if(!a)return fail(422,'Artikelstammdaten oder Mindestbestand ungültig');
  if(data.revision!==item.revision)return fail(409,'Artikel wurde zwischenzeitlich geändert – bitte aktualisieren');
  if(item.has_purchases&&a.unit!==item.unit)return fail(409,'Mengeneinheit ist mit Bestellwesen verknüpft');
  if(item.has_movements&&a.unit!==item.unit)return fail(409,'Mengeneinheit nach erster Lagerbewegung nicht mehr änderbar');
  const result=await db.batch([
   db.prepare("UPDATE OR IGNORE materials SET sku=?,name=?,category=?,location=?,unit=?,minimum_milli=?,manufacturer=?,format=?,grammage=?,notes=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=? AND revision=? AND (unit=? OR NOT EXISTS(SELECT 1 FROM material_movements WHERE material_id=materials.id)) AND (unit=? OR (NOT EXISTS(SELECT 1 FROM purchase_offers WHERE material_id=materials.id) AND NOT EXISTS(SELECT 1 FROM purchase_orders WHERE material_id=materials.id AND status IN ('requested','approved','ordered','partial'))))").bind(a.sku,a.name,a.category,a.location,a.unit,a.minimum_milli,a.manufacturer,a.format,a.grammage,a.notes,user.email,id,item.revision,a.unit,a.unit),
   audit(db,user,'material-edit',id,item,a)
  ]);
  if(result[0].meta?.changes!==1)return fail(409,'Artikelnummer vergeben oder Artikel zwischenzeitlich geändert');
  return json({material:await getItem(db,id)});
 }
 if(method==='GET'){
  const cursor=url.searchParams.get('before'),before=cursor===null?Number.MAX_SAFE_INTEGER:Number(cursor);
  if(!Number.isSafeInteger(before)||before<=0)return fail(422,'Ungültige Historienseite');
  const {results=[]}=await db.prepare('SELECT seq,id,direction,quantity_milli,stock_after_milli,unit,note,reference,kind,counted_milli,actor_initials,created_at FROM material_movements WHERE material_id=? AND seq<? ORDER BY seq DESC LIMIT 51').bind(id,before).all();
  const movements=results.slice(0,50);
  return json({movements,next:results.length>50?movements.at(-1).seq:null});
 }
 if(method!=='POST')return fail(405,'Methode nicht erlaubt');
 if(!['admin','user'].includes(user.role))return fail(403,'Nur berechtigte Mitarbeiter');
 const data=await readBody(request);
 if(data.direction==='count'&&user.role!=='admin')return fail(403,'Nur Administratoren dürfen Inventurkorrekturen buchen');
 const m=validateMovement(data,item.unit,item.stock_milli);
 if(!m)return fail(422,data.direction==='count'?'Inventur: gültigen Ist-Bestand und Korrekturgrund angeben':'Bewegung, Menge oder Beleg ungültig');
 if(data.revision!==item.revision)return fail(409,'Bestand wurde zwischenzeitlich geändert – bitte aktualisieren');
 if(m.kind==='inventory'&&m.quantity_milli===0)return json({material:item,unchanged:true});
 const delta=m.direction==='in'?m.quantity_milli:-m.quantity_milli;
 if(item.stock_milli+delta<0)return fail(409,'Nicht genug Bestand vorhanden');
 if(item.stock_milli+delta>MAX_MILLI)return fail(422,'Maximalbestand überschritten');
 const movementId=crypto.randomUUID();
 // Guard against simultaneous bookings/edits. Ledger trigger updates balance in this very statement.
 const result=await db.prepare('INSERT INTO material_movements(id,material_id,direction,quantity_milli,stock_after_milli,unit,note,actor,actor_initials,reference,kind,counted_milli) SELECT ?,id,?,?,stock_milli+?,unit,?,?,?,?,?,? FROM materials WHERE id=? AND revision=? AND stock_milli+? BETWEEN 0 AND ? RETURNING id').bind(movementId,m.direction,m.quantity_milli,delta,m.note,user.email,user.initials,m.reference,m.kind,m.counted_milli,id,item.revision,delta,MAX_MILLI).first();
 if(!result)return fail(409,'Bestand wurde zwischenzeitlich geändert – bitte aktualisieren');
 return json({material:await getItem(db,id),movementId},201);
}
