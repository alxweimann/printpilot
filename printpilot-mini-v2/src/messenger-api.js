import {cleanText} from './material-model.js';
import {testKeyring,seal,unseal} from './messenger-crypto.js';
const P='/api/v2/messenger',idOK=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id),roomOK=id=>id==='team'||idOK(id);
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer'}});
const fail=(status,error)=>reply({error},status);
const staff="active=1 AND role IN ('admin','user') AND length(initials) BETWEEN 2 AND 4";
const acl="(r.kind='team' OR EXISTS(SELECT 1 FROM messenger_members mm WHERE mm.room_id=r.id AND mm.email=?))";
const staffCheck="EXISTS(SELECT 1 FROM users WHERE email=? AND "+staff+")";
const roomAccess=(db,id,u)=>db.prepare("SELECT r.* FROM messenger_rooms r WHERE r.id=? AND "+acl+" AND "+staffCheck).bind(id,u.email,u.email).first();
const messageContext=(row)=>['message',row.room_id,row.client_id,row.sender_email.toLowerCase(),row.sender_initials];
const titleContext=(id)=>['group-title',id];
async function messagePublic(ring,row,u){return {seq:row.seq,client_id:row.client_id,sender:row.sender_initials,own:row.sender_email.toLowerCase()===u.email,created_at:row.created_at,text:await unseal(ring,row,messageContext(row))}}
const numeric=s=>typeof s==='string'&&/^\d{1,15}$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;
export async function messengerApi(req,env,u,readBody){
 if(!['admin','user'].includes(u.role))return fail(403,'Messenger nur für Mitarbeiter');
 const ring=await testKeyring(env);if(!ring)return fail(503,'Geschützter Messenger-Pilot nicht aktiviert. Keine Nachrichten werden gespeichert.');
 const db=env.DB,url=new URL(req.url),path=url.pathname,method=req.method;
 const me=await db.prepare("SELECT initials FROM users WHERE email=? AND "+staff).bind(u.email).first();
 if(!me)return fail(403,'Aktives Mitarbeiterkürzel mit zwei bis vier Zeichen erforderlich');
 const person={...u,initials:me.initials};
 try{
  if(path===P&&method==='GET'){
   const [people,rooms,members]=await Promise.all([
    db.prepare("SELECT initials FROM users WHERE "+staff+" ORDER BY initials LIMIT 201").all(),
    db.prepare(`SELECT r.id,r.kind,r.created_at,r.title_box,r.title_nonce,r.title_key,
      (SELECT MAX(m.created_at) FROM messenger_messages m WHERE m.room_id=r.id) AS last_at,
      (SELECT COUNT(*) FROM messenger_messages m WHERE m.room_id=r.id AND m.sender_email<>? AND m.seq>COALESCE((SELECT last_seq FROM messenger_reads q WHERE q.room_id=r.id AND q.email=?),0)) AS unread
      FROM messenger_rooms r WHERE ${acl} AND ${staffCheck} ORDER BY r.kind='team' DESC,COALESCE(last_at,r.created_at) DESC,r.id LIMIT 201`).bind(u.email,u.email,u.email,u.email).all(),
    db.prepare(`SELECT mm.room_id,us.initials,mm.email,us.active,us.role FROM messenger_members mm JOIN messenger_rooms r ON r.id=mm.room_id JOIN users us ON us.email=mm.email WHERE ${acl} AND ${staffCheck} ORDER BY us.initials LIMIT 4001`).bind(u.email,u.email).all()
   ]);
   if(people.results.length>200||rooms.results.length>200||members.results.length>4000)return fail(409,'Messenger benötigt Paginierung');
   const result=await Promise.all(rooms.results.map(async r=>{
    const roster=members.results.filter(m=>m.room_id===r.id);
    const title=r.kind==='team'?'Team · Druckerei':r.kind==='direct'?(roster.find(m=>m.email.toLowerCase()!==u.email)?.initials||'Direktnachricht'):await unseal(ring,{box:r.title_box,nonce:r.title_nonce,key_id:r.title_key},titleContext(r.id));
    return {id:r.id,kind:r.kind,title,created_at:r.created_at,last_at:r.last_at,unread:r.unread,members:r.kind==='team'?people.results.map(p=>p.initials):roster.map(m=>m.initials)};
   }));
   return reply({me:me.initials,people:people.results.filter(p=>p.initials!==me.initials).map(p=>p.initials),rooms:result,security:'test-server-encryption-not-e2ee'});
  }
  if(path===P+'/rooms'&&method==='POST'){
   const d=await readBody(req),kind=d.kind,selection=d.members;
   if(!['direct','group'].includes(kind)||!Array.isArray(selection)||selection.length<1||selection.length>(kind==='direct'?1:19)||new Set(selection).size!==selection.length||
    selection.some(s=>typeof s!=='string'||s===me.initials||s.length<2||s.length>4))return fail(422,'Gültige Teilnehmer auswählen');
   const title=kind==='group'?cleanText(d.title,80):null;if(kind==='group'&&!title)return fail(422,'Gruppenname erforderlich');
   const people=await db.prepare("SELECT email,initials FROM users WHERE "+staff+" AND initials IN ("+selection.map(()=>'?').join(',')+")").bind(...selection).all();
   if(people.results.length!==selection.length)return fail(409,'Teilnehmer nicht verfügbar – bitte aktualisieren');
   const members=[u.email,...people.results.map(p=>p.email.toLowerCase())].sort(),direct=kind==='direct'?JSON.stringify(members):null;
   if(direct){const existing=await db.prepare('SELECT id FROM messenger_rooms WHERE direct_key=?').bind(direct).first();if(existing)return reply({id:existing.id});}
   const id=crypto.randomUUID(),encrypted=kind==='group'?await seal(ring,title,titleContext(id)):null;
   const insert=await db.prepare("INSERT OR IGNORE INTO messenger_rooms(id,kind,created_by,direct_key,member_json,title_box,title_nonce,title_key) VALUES(?,?,?,?,?,?,?,?) RETURNING id").bind(id,kind,u.email,direct,JSON.stringify(members),encrypted?.box??null,encrypted?.nonce??null,encrypted?.key_id??null).first();
   if(!insert&&direct){const existing=await db.prepare('SELECT id FROM messenger_rooms WHERE direct_key=?').bind(direct).first();if(existing)return reply({id:existing.id});}
   if(!insert)return fail(409,'Gespräch konnte nicht erstellt werden');
   return reply({id},201);
  }
  const route=path.match(/^\/api\/v2\/messenger\/rooms\/([^/]+)\/(messages|read)$/);
  if(!route||!roomOK(route[1]))return fail(404,'Gespräch nicht gefunden');
  const [,id,action]=route;
  if(!await roomAccess(db,id,person))return fail(404,'Gespräch nicht gefunden');
  if(action==='messages'&&method==='GET'){
   const before=url.searchParams.get('before'),after=url.searchParams.get('after');
   if(before!==null&&after!==null||before!==null&&(!numeric(before))||after!==null&&numeric(after)===null)return fail(422,'Ungültiger Verlaufscursor');
   const asc=after!==null,operator=asc?'>':'<',cursor=asc?numeric(after):before!==null?numeric(before):Number.MAX_SAFE_INTEGER;
   const data=await db.prepare(`SELECT m.* FROM messenger_messages m JOIN messenger_rooms r ON r.id=m.room_id WHERE r.id=? AND ${acl} AND ${staffCheck} AND m.seq ${operator} ? ORDER BY m.seq ${asc?'ASC':'DESC'} LIMIT 51`).bind(id,u.email,u.email,cursor).all();
   const hasMore=data.results.length>50,selected=data.results.slice(0,50);if(!asc)selected.reverse();
   return reply({messages:await Promise.all(selected.map(m=>messagePublic(ring,m,person))),hasMore});
  }
  if(action==='read'&&method==='POST'){
   const d=await readBody(req),seq=d.seq;
   if(!Number.isSafeInteger(seq)||seq<1)return fail(422,'Ungültige Leseposition');
   const current=await db.prepare(`INSERT INTO messenger_reads(room_id,email,last_seq) SELECT r.id,?,m.seq FROM messenger_messages m JOIN messenger_rooms r ON r.id=m.room_id WHERE r.id=? AND m.seq=? AND ${acl} AND ${staffCheck}
    ON CONFLICT(room_id,email) DO UPDATE SET last_seq=MAX(last_seq,excluded.last_seq) RETURNING last_seq`).bind(u.email,id,seq,u.email,u.email).first();
   return current?reply({last_seq:current.last_seq}):fail(409,'Leseposition nicht verfügbar');
  }
  if(action==='messages'&&method==='POST'){
   const d=await readBody(req),client_id=d.client_id,text=cleanText(d.text,4000,true,true);
   if(!idOK(client_id)||!text||new TextEncoder().encode(text).length>12000)return fail(422,'Nachricht ungültig (maximal 4.000 Zeichen)');
   const row={room_id:id,client_id,sender_email:u.email,sender_initials:me.initials};
   const previous=await db.prepare('SELECT * FROM messenger_messages WHERE sender_email=? AND client_id=?').bind(u.email,client_id).first();
   const duplicate=async(old)=>old.room_id===id&&await unseal(ring,old,messageContext(old))===text?reply({message:await messagePublic(ring,old,person)}):fail(409,'Nachrichtenkennung schon verwendet');
   if(previous)return await duplicate(previous);
   const encrypted=await seal(ring,text,messageContext(row));
   const inserted=await db.prepare(`INSERT OR IGNORE INTO messenger_messages(room_id,client_id,sender_email,sender_initials,box,nonce,key_id)
     SELECT r.id,?,?,?,?,?,? FROM messenger_rooms r WHERE r.id=? AND ${acl} AND ${staffCheck} RETURNING *`).bind(client_id,u.email,me.initials,encrypted.box,encrypted.nonce,encrypted.key_id,id,u.email,u.email).first();
   if(inserted)return reply({message:await messagePublic(ring,inserted,person)},201);
   const old=await db.prepare('SELECT * FROM messenger_messages WHERE sender_email=? AND client_id=?').bind(u.email,client_id).first();
   if(old)return await duplicate(old);
   return fail(409,'Nachricht nicht gespeichert – bitte erneut versuchen');
  }
  return fail(405,'Methode nicht erlaubt');
 }catch(e){
  if(e.message==='Payload zu groß')return fail(413,e.message);
  if(e.message==='Ungültiges JSON')return fail(400,e.message);
  if(/Messenger: Teilnehmer|UNIQUE constraint failed: messenger_members/.test(e.message))return fail(409,'Teilnehmer geändert – bitte aktualisieren');
  // Never log plaintext, key data, ciphertext, request body or decrypt errors.
  return fail(503,'Messenger nicht verfügbar – Testkonfiguration oder Datenbank prüfen');
 }
}
