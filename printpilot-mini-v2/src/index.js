import {messengerApi} from './messenger-api.js';
import {messengerHtml} from './messenger-ui.js';
import {purchaseApi} from './purchase-api.js';
import {purchaseHtml} from './purchase-ui.js';
import {materialApi} from './material-api.js';
import {materialHtml} from './material-ui.js';
import {dashboardHtml} from './dashboard.js';
import {productionHtml} from './production-ui.js';
import {productionPreview21Html} from './production-preview-21.js';
// PrintPilot Mini 2.0 — isolated staging API. Fail closed without Cloudflare Access.
const STATUSES = new Set(['Neu / ungeprüft','Daten fehlen','Auftragstasche fehlt','In Korrektur','Wartet auf Freigabe','Freigegeben','In Produktion','Weiterverarbeitung','Fertig','Problem / Verzögerung']);
const ROLES = new Set(['admin','user','display']);
const WRITE_HEADERS = {'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:WRITE_HEADERS});}
function failure(status,message){return reply({error:message},status);}
function safeJson(str){try{return JSON.parse(str)}catch{return null}}
function validDate(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T12:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v;}
function normalizeJob(data){
 if(!data||typeof data!=='object'||Array.isArray(data))return null;
 const id=String(data.id??'').trim(),customer=String(data.customer??'').trim(),product=String(data.product??'').trim(),date=data.date;
 if(!id||id.length>40||!customer||customer.length>120||!product||product.length>160||!validDate(date))return null;
 if(typeof data.status!=='string'||!STATUSES.has(data.status))return null;
 const steps=data.steps??[];
 if(!Array.isArray(steps)||steps.length>30||steps.some(v=>typeof v!=='string'||v.length>80))return null;
 const quantity=String(data.quantity??''),machine=String(data.machine??''),notes=String(data.notes??'');
 if(quantity.length>50||machine.length>120||notes.length>500)return null;
 // Optional 2.1 field: do not erase it when a legacy 2.0 editor omits it.
 const result={id,customer,product,date,status:data.status,steps,quantity,machine,notes,fixed:data.fixed===true};
 if(Object.prototype.hasOwnProperty.call(data,'hint')){
   if(typeof data.hint!=='string'||data.hint.length>400)return null;
   result.hint=data.hint.trim();
 }
 if(Object.prototype.hasOwnProperty.call(data,'dueDate')){
   if(data.dueDate!==''&&!validDate(data.dueDate))return null;
   result.dueDate=data.dueDate;
 }
 if(Object.prototype.hasOwnProperty.call(data,'plannedMinutes')){
   if(data.plannedMinutes!==null&&(!Number.isSafeInteger(data.plannedMinutes)||data.plannedMinutes<1||data.plannedMinutes>1440))return null;
   result.plannedMinutes=data.plannedMinutes;
 }
 return result;
}
function rowToJob(row){return {...safeJson(row.payload),revision:row.revision,archived:Boolean(row.archived),position:row.position,updatedAt:row.updated_at};}
function audit(db,actor,action,id,before,after){return db.prepare('INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json) SELECT ?,?,?,?,?,?,? WHERE changes()=1').bind(crypto.randomUUID(),actor,action,'job',id,before?JSON.stringify(before):null,after?JSON.stringify(after):null);}
async function body(request){const raw=await request.text();if(raw.length>25000)throw new Error('Payload zu groß');const data=safeJson(raw);if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Ungültiges JSON');return data;}
async function checkedIdentity(ctx,db){
 if(!ctx.access)return null; // no header trust, Access-attested context only
 const identity=await ctx.access.getIdentity();
 const email=String(identity?.email??'').trim().toLowerCase();
 if(!email||email.length>254)return null;
 const user=await db.prepare('SELECT role FROM users WHERE email=? AND active=1').bind(email).first();
 if(!user||!ROLES.has(user.role))return null;
 const code=await db.prepare('SELECT initials FROM users WHERE email=? AND active=1').bind(email).first();
 return {email,role:user.role,initials:code?.initials||email.slice(0,3).toUpperCase()};
}
export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname!=='/'&&url.pathname!=='/classic'&&url.pathname!=='/preview-21'&&url.pathname!=='/materials'&&url.pathname!=='/purchases'&&url.pathname!=='/messenger'&&!url.pathname.startsWith('/api/v2/'))return failure(404,'Nicht gefunden');
  if(!env.DB)return failure(503,'Datenbank nicht konfiguriert');
  let user;
  try{user=await checkedIdentity(ctx,env.DB)}catch(e){return failure(503,'Authentifizierung nicht verfügbar')}
  if(!user)return failure(403,'Zugriff verweigert');
  const {method}=request;
  if(method!=='GET'){
   if(user.role!=='admin'&&!(user.role==='user'&&method==='POST'&&(/^\/api\/v2\/jobs\/[^/]+\/steps\/\d+$/.test(url.pathname)||/^\/api\/v2\/jobs\/[^/]+\/comments$/.test(url.pathname)||/^\/api\/v2\/materials\/[^/]+\/movements$/.test(url.pathname)||url.pathname==='/api/v2/purchases/orders'||url.pathname==='/api/v2/messenger/rooms'||/^\/api\/v2\/messenger\/rooms\/[^/]+\/(messages|read)$/.test(url.pathname))))return failure(403,'Nur Lesezugriff');
   if(request.headers.get('X-Requested-With')!=='PrintPilotMini'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return failure(415,'JSON-Anfrage mit Schutzheader erforderlich');
  }
  const path=url.pathname,db=env.DB;
  if(path==='/preview-21'&&method==='GET')return new Response(productionPreview21Html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
  if(path==='/materials'&&method==='GET')return new Response(materialHtml(false),{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
  if(path==='/purchases'&&method==='GET')return new Response(purchaseHtml(false),{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
  if(path==='/messenger'&&method==='GET'){
   if(!['admin','user'].includes(user.role))return failure(403,'Messenger nur für Mitarbeiter');
   return new Response(messengerHtml(false),{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
  }
  if(path==='/classic'&&method==='GET')return new Response(productionHtml,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
  if(path==='/'&&method==='GET')return new Response(dashboardHtml,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
  try{
   if(path==='/api/v2/messenger'||path.startsWith('/api/v2/messenger/'))return await messengerApi(request,env,user,body);
   if(path==='/api/v2/purchases'||path.startsWith('/api/v2/purchases/'))return await purchaseApi(request,db,user,body);
   if(path==='/api/v2/materials'||path.startsWith('/api/v2/materials/'))return await materialApi(request,db,user,body);
   if(path==='/api/v2/me'&&method==='GET')return reply({email:user.email,role:user.role});
   if(path==='/api/v2/jobs'&&method==='GET'){
    const rows=await db.prepare('SELECT * FROM jobs ORDER BY archived ASC, planned_date ASC, position ASC, id ASC LIMIT 5001').all();
    if((rows.results||[]).length>5000)return failure(409,'Mehr als 5.000 Aufträge: vollständige Liste kann nicht sicher geladen werden. Daten nicht überschreiben.');
    return reply({jobs:(rows.results||[]).map(rowToJob)});
   }
   if(path==='/api/v2/machines'&&method==='GET'){
    const rows=await db.prepare('SELECT name FROM machines ORDER BY name').all();
    return reply({machines:(rows.results||[]).map(x=>x.name)});
   }
   // Shared machine catalog. Only administrators may change it.
   if(path==='/api/v2/machines'&&method==='POST'){
    if(user.role!=='admin')return failure(403,'Nur Administratoren verwalten Maschinen');
    const data=await body(request),name=String(data.name??'').trim();
    if(!name||name.length>120)return failure(422,'Maschinenname ungültig');
    const batch=await db.batch([
      db.prepare('INSERT OR IGNORE INTO machines(name) VALUES(?)').bind(name),
      db.prepare('INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,after_json) SELECT ?,?,?,?,?,? WHERE changes()=1').bind(crypto.randomUUID(),user.email,'machine-create','machine',name,JSON.stringify({name}))
    ]);
    if(batch[0].meta?.changes!==1)return failure(409,'Maschine existiert bereits');
    return reply({name},201);
   }
   const machineMatch=path.match(/^\/api\/v2\/machines\/([^/]+)$/);
   if(machineMatch&&(method==='PUT'||method==='DELETE')){
    if(user.role!=='admin')return failure(403,'Nur Administratoren verwalten Maschinen');
    const name=decodeURIComponent(machineMatch[1]);
    if(!name||name.length>120)return failure(422,'Maschinenname ungültig');
    if(!await db.prepare('SELECT name FROM machines WHERE name=?').bind(name).first())return failure(404,'Maschine nicht gefunden');
    if(method==='PUT'){
      const data=await body(request),newName=String(data.name??'').trim();
      if(!newName||newName.length>120)return failure(422,'Neuer Maschinenname ungültig');
      if(newName===name)return reply({name});
      const linked=await db.prepare("SELECT COUNT(*) AS count FROM jobs WHERE json_extract(payload,'$.machine')=?").bind(name).first();
      if(linked.count>0)return failure(409,'Maschine ist in Aufträgen verwendet. Diese Aufträge zuerst gezielt umstellen.');
      const batch=await db.batch([
       db.prepare('UPDATE OR IGNORE machines SET name=? WHERE name=?').bind(newName,name),
       db.prepare('INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json) SELECT ?,?,?,?,?,?,? WHERE changes()=1').bind(crypto.randomUUID(),user.email,'machine-rename','machine',name,JSON.stringify({name}),JSON.stringify({name:newName}))
      ]);
      if(batch[0].meta?.changes!==1)return failure(409,'Neuer Maschinenname existiert bereits');
      return reply({name:newName});
    }
    const batch=await db.batch([
      db.prepare('DELETE FROM machines WHERE name=?').bind(name),
      db.prepare('INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json) SELECT ?,?,?,?,?,? WHERE changes()=1').bind(crypto.randomUUID(),user.email,'machine-delete','machine',name,JSON.stringify({name}))
    ]);
    if(batch[0].meta?.changes!==1)return failure(409,'Maschine wurde zwischenzeitlich geändert');
    return reply({ok:true});
   }

   // Append-only job comments: all authenticated roles may read; admin and USER may write.
   // Author identity always comes from Cloudflare Access, never from client input.
   const commentMatch=path.match(/^\/api\/v2\/jobs\/([^/]+)\/comments$/);
   if(commentMatch&&(method==='GET'||method==='POST')){
     const jobId=decodeURIComponent(commentMatch[1]);
     if(!jobId||jobId.length>40)return failure(422,'Ungültige Auftragsnummer');
     const exists=await db.prepare('SELECT id,archived FROM jobs WHERE id=?').bind(jobId).first();
     if(!exists)return failure(404,'Auftrag nicht gefunden');
     if(method==='GET'){
       const rows=await db.prepare('SELECT id,job_id,actor_initials,message,created_at FROM job_comments WHERE job_id=? ORDER BY created_at ASC,id ASC LIMIT 501').bind(jobId).all();
       if((rows.results||[]).length>500)return failure(409,'Kommentargrenze erreicht, Paginierung erforderlich');
       return reply({comments:rows.results||[]});
     }
     if(user.role!=='admin'&&user.role!=='user')return failure(403,'Nur berechtigte Mitarbeiter');
     if(exists.archived)return failure(409,'Archivierter Auftrag kann nicht kommentiert werden');
     const data=await body(request);
     if(typeof data.message!=='string')return failure(422,'Kommentartext erforderlich');
     const message=data.message.trim();
     if(!message||message.length>1500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(message))return failure(422,'Kommentartext ungültig (maximal 1500 Zeichen)');
     const id=crypto.randomUUID(),initials=String(user.initials).slice(0,4).toUpperCase();
     const entry={id,job_id:jobId,actor_initials:initials,message,created_at:new Date().toISOString()};
     const result=await db.batch([
       db.prepare('INSERT INTO job_comments(id,job_id,actor,actor_initials,message) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM jobs WHERE id=? AND archived=0)').bind(id,jobId,user.email,initials,message,jobId),
       db.prepare('INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,after_json) SELECT ?,?,?,?,?,? WHERE changes()=1').bind(crypto.randomUUID(),user.email,'comment-add','job',jobId,JSON.stringify({commentId:id,initials,message}))
     ]);
     if(result[0].meta?.changes!==1)return failure(409,'Auftrag zwischenzeitlich archiviert');
     return reply({comment:entry},201);
   }

   if(path==='/api/v2/finishing'&&method==='GET'){
     const rows=await db.prepare('SELECT job_id,step_index,completed,actor,actor_initials,changed_at FROM finishing_steps ORDER BY job_id,step_index LIMIT 150001').all();
     if((rows.results||[]).length>150000)return failure(409,'Zu viele Verarbeitungsschritte');
     return reply({steps:(rows.results||[]).map(s=>user.role==='admin'?s:({job_id:s.job_id,step_index:s.step_index,completed:s.completed,actor_initials:s.actor_initials,changed_at:s.changed_at}))});
   }
   const stepMatch=path.match(/^\/api\/v2\/jobs\/([^/]+)\/steps\/(\d+)$/);
   if(stepMatch&&method==='POST'){
     if(user.role!=='admin'&&user.role!=='user')return failure(403,'Nur berechtigte Mitarbeiter');
     const jobId=decodeURIComponent(stepMatch[1]),stepIndex=Number(stepMatch[2]);
     if(!jobId||jobId.length>40||!Number.isSafeInteger(stepIndex)||stepIndex<0||stepIndex>=30)return failure(422,'Ungültiger Verarbeitungsschritt');
     const data=await body(request);
     if(typeof data.completed!=='boolean')return failure(422,'Erledigt-Status erforderlich');
     const job=await db.prepare('SELECT id,payload,archived FROM jobs WHERE id=?').bind(jobId).first();
     if(!job)return failure(404,'Auftrag nicht gefunden');
     if(job.archived)return failure(409,'Archivierter Auftrag');
     const parsed=safeJson(job.payload),steps=parsed?.steps;
     if(!Array.isArray(steps)||stepIndex>=steps.length)return failure(422,'Verarbeitungsschritt nicht vorhanden');
     const was=await db.prepare('SELECT completed,actor,actor_initials,changed_at FROM finishing_steps WHERE job_id=? AND step_index=?').bind(jobId,stepIndex).first();
     const oldCompleted=was?.completed===1;
     if(oldCompleted===data.completed)return reply({ok:true,unchanged:true,stepIndex,completed:data.completed,actor:was?.actor||null,initials:was?.actor_initials||null,changedAt:was?.changed_at||null});
     const initials=String(user.initials).slice(0,4).toUpperCase(),id=crypto.randomUUID();
     const after={jobId,stepIndex,name:steps[stepIndex],completed:data.completed,actor:user.email,initials};
     const result=await db.batch([
       db.prepare('INSERT INTO finishing_steps(job_id,step_index,completed,actor,actor_initials,changed_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(job_id,step_index) DO UPDATE SET completed=excluded.completed,actor=excluded.actor,actor_initials=excluded.actor_initials,changed_at=CURRENT_TIMESTAMP WHERE completed<>excluded.completed').bind(jobId,stepIndex,data.completed?1:0,user.email,initials),
       db.prepare('INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json) SELECT ?,?,?,?,?,?,? WHERE changes()=1').bind(id,user.email,'finishing-toggle','job',jobId,JSON.stringify({jobId,stepIndex,completed:oldCompleted}),JSON.stringify(after))
     ]);
     if(result[0].meta?.changes!==1)return failure(409,'Verarbeitungsschritt wurde zwischenzeitlich geändert');
     return reply({ok:true,stepIndex,completed:data.completed,actor:user.email,initials,changedAt:new Date().toISOString()});
   }

   if(path==='/api/v2/audit'&&method==='GET'){
    if(user.role!=='admin')return failure(403,'Nur Administrator');
    const rows=await db.prepare('SELECT event_id,timestamp,actor,action,entity_type,entity_id FROM audit_log ORDER BY timestamp DESC LIMIT 100').all();
    return reply({events:rows.results||[]});
   }
   if(path==='/api/v2/jobs'&&method==='POST'){
    const data=await body(request),j=normalizeJob(data);
    if(!j)return failure(422,'Pflichtfelder, Datum oder Status ungültig');
    if(await db.prepare('SELECT id FROM jobs WHERE id=?').bind(j.id).first())return failure(409,'Auftragsnummer existiert bereits');
    const next=(await db.prepare('SELECT COALESCE(MAX(position),0)+1024 AS p FROM jobs WHERE planned_date=? AND archived=0').bind(j.date).first()).p;
    const batch=await db.batch([
     db.prepare('INSERT OR IGNORE INTO jobs(id,payload,planned_date,status,position,updated_by) VALUES(?,?,?,?,?,?)').bind(j.id,JSON.stringify(j),j.date,j.status,next,user.email),
     audit(db,user.email,'create',j.id,null,j)
    ]);
    if(batch[0].meta?.changes!==1)return failure(409,'Auftragsnummer wurde bereits vergeben');
    return reply({job:{...j,revision:1,archived:false,position:next}},201);
   }
   const match=path.match(/^\/api\/v2\/jobs\/([^/]+)(?:\/(archive|restore|move))?$/);
   if(!match)return failure(404,'Nicht gefunden');
   const id=decodeURIComponent(match[1]),action=match[2];
   if(id.length>40)return failure(400,'Ungültige Auftragsnummer');
   const beforeRow=await db.prepare('SELECT * FROM jobs WHERE id=?').bind(id).first();
   if(!beforeRow)return failure(404,'Auftrag nicht gefunden');
   const previous=rowToJob(beforeRow);
   if(action==='move'&&method==='POST'){
    const data=await body(request);
    if(!Number.isSafeInteger(data.revision)||data.revision!==beforeRow.revision)return failure(409,'Auftrag wurde zwischenzeitlich geändert');
    if(previous.archived)return failure(409,'Archivierte Aufträge können nicht verschoben werden');
    if(!validDate(data.date))return failure(422,'Ungültiges Zieldatum');
    if(previous.fixed&&data.date!==previous.date&&data.confirmFixedMove!==true)return failure(409,'Fixtermin: Verschieben muss ausdrücklich bestätigt werden');
    const relativeId=data.relativeId===null||data.relativeId===undefined?null:String(data.relativeId);
    if(relativeId!==null&&(relativeId.length>40||relativeId===id))return failure(422,'Ungültiger Bezug');
    const targetRows=await db.prepare('SELECT id,position FROM jobs WHERE planned_date=? AND archived=0 AND id<>? ORDER BY position ASC,id ASC').bind(data.date,id).all();
    const target=targetRows.results||[];
    let index=target.length;
    if(relativeId!==null){
      const i=target.findIndex(x=>x.id===relativeId);
      if(i<0)return failure(409,'Zielauftrag nicht mehr vorhanden');
      index=i+(data.after===true?1:0);
    }
    const prev=index>0?Number(target[index-1].position):null;
    const next=index<target.length?Number(target[index].position):null;
    // Real-valued midpoint allows insertion without shifting other jobs.
    // If precision is exhausted, require controlled reindexing rather than
    // silently changing any unrelated record.
    const position=prev===null&&next===null?1024:
      prev===null?next-1024:next===null?prev+1024:(prev+next)/2;
    if(!Number.isFinite(position)||(prev!==null&&position<=prev)||(next!==null&&position>=next))
      return failure(409,'Sortierung benötigt eine Neuordnung. Keine Daten verändert.');
    const rev=beforeRow.revision+1;
    const movedPayload={...safeJson(beforeRow.payload),date:data.date};
    const batch=await db.batch([
      db.prepare('UPDATE jobs SET payload=?,planned_date=?,position=?,revision=?,updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=? AND revision=? AND archived=0').bind(JSON.stringify(movedPayload),data.date,position,rev,user.email,id,beforeRow.revision),
      audit(db,user.email,'move',id,previous,{...movedPayload,archived:false,position,revision:rev})
    ]);
    if(batch[0].meta?.changes!==1)return failure(409,'Auftrag wurde zwischenzeitlich geändert');
    return reply({ok:true,revision:rev,date:data.date,position});
   }
   if(action&&method==='POST'){
    const data=await body(request);
    if(!Number.isSafeInteger(data.revision)||data.revision!==beforeRow.revision)return failure(409,'Auftrag wurde zwischenzeitlich geändert');
    if(action==='archive'&&(previous.status!=='Fertig'||previous.archived))return failure(409,'Nur fertige aktive Aufträge können abgelegt werden');
    if(action==='restore'&&!previous.archived)return failure(409,'Auftrag ist nicht archiviert');
    const newArchived=action==='archive'?1:0,newRev=beforeRow.revision+1;
    const batch=await db.batch([
      db.prepare('UPDATE jobs SET archived=?,revision=?,updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=? AND revision=?').bind(newArchived,newRev,user.email,id,beforeRow.revision),
      audit(db,user.email,action,id,previous,{...previous,archived:Boolean(newArchived),revision:newRev})
    ]);
    if(batch[0].meta?.changes!==1)return failure(409,'Auftrag wurde zwischenzeitlich geändert');
    return reply({ok:true,revision:newRev});
   }
   if(!action&&method==='PUT'){
    const data=await body(request);
    if(!Number.isSafeInteger(data.revision)||data.revision!==beforeRow.revision)return failure(409,'Auftrag wurde zwischenzeitlich geändert');
    const validated=normalizeJob(data);
    if(!validated||validated.id!==id)return failure(422,'Auftragsdaten ungültig');
    // Preserve original, unmodified extension fields (e.g. legacy import metadata)
    // while applying only the explicitly validated editable fields from the client.
    // Never copy client-supplied unknown properties into the persisted payload.
    const storedPayload=safeJson(beforeRow.payload);
    if(!storedPayload||typeof storedPayload!=='object'||Array.isArray(storedPayload))return failure(500,'Gespeicherter Auftrag ist beschädigt');
    const next={...storedPayload,...validated};
    if(previous.fixed&&next.date!==previous.date&&data.confirmFixedMove!==true)return failure(409,'Fixtermin: Verschieben muss ausdrücklich bestätigt werden');
    const nextRev=beforeRow.revision+1;
    // A normal form edit can change the planned date, not only the dedicated
    // move endpoint. Place such jobs at the END of the new day's queue.
    // Never inherit a position from the old day.
    let nextPosition=beforeRow.position;
    if(next.date!==previous.date){
      const tail=await db.prepare('SELECT COALESCE(MAX(position),0)+1024 AS p FROM jobs WHERE planned_date=? AND archived=0 AND id<>?').bind(next.date,id).first();
      nextPosition=tail.p;
    }
    const batch=await db.batch([
     db.prepare('UPDATE jobs SET payload=?,planned_date=?,status=?,position=?,revision=?,updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=? AND revision=?').bind(JSON.stringify(next),next.date,next.status,nextPosition,nextRev,user.email,id,beforeRow.revision),
     audit(db,user.email,'update',id,previous,{...next,position:nextPosition,revision:nextRev,archived:previous.archived})
    ]);
    if(batch[0].meta?.changes!==1)return failure(409,'Auftrag wurde zwischenzeitlich geändert');
    return reply({job:{...next,revision:nextRev,position:nextPosition,archived:previous.archived}});
   }
   if(!action&&method==='DELETE'){
    if(user.role!=='admin')return failure(403,'Nur Administrator darf endgültig löschen');
    const data=await body(request);
    if(!Number.isSafeInteger(data.revision)||data.revision!==beforeRow.revision)return failure(409,'Auftrag wurde zwischenzeitlich geändert');
    if(data.confirmPermanentDelete!==true||data.confirmId!==id)return failure(422,'Endgültiges Löschen muss mit der Auftragsnummer bestätigt werden');
    const batch=await db.batch([
     db.prepare('DELETE FROM jobs WHERE id=? AND revision=?').bind(id,beforeRow.revision),
     audit(db,user.email,'delete',id,previous,null)
    ]);
    if(batch[0].meta?.changes!==1)return failure(409,'Auftrag wurde zwischenzeitlich geändert');
    return reply({ok:true});
   }
   return failure(405,'Methode nicht erlaubt');
  }catch(e){
   if(e.message==='Payload zu groß')return failure(413,e.message);
   if(e.message==='Ungültiges JSON')return failure(400,e.message);
   return failure(500,'Interner Fehler');
  }
 }
};
