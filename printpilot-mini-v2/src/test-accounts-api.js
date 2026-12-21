// Isolated protected test administration only. Cloudflare Access is managed separately.
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'cache-control':'no-store','content-type':'application/json; charset=utf-8','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
const error=(status,message)=>reply({error:message},status);
const roles=['admin','user','display'];
const version="COALESCE((SELECT a.event_id FROM audit_log a WHERE a.entity_type='test-account' AND a.entity_id=u.email ORDER BY a.rowid DESC LIMIT 1),'initial')";
const select="SELECT u.email,u.initials,u.role,u.active,u.created_at,EXISTS(SELECT 1 FROM test_superadmins s WHERE s.email=u.email) AS owner,"+version+" AS revision FROM users u";
const profile=row=>({email:row.email,initials:row.initials,role:row.owner===1?'SUPERADMIN':row.role.toUpperCase(),active:row.active===1,superadmin:row.owner===1,revision:row.revision,createdAt:row.created_at});
const read=async(db,email)=>db.prepare(select+' WHERE u.email=?').bind(email).first();
async function list(db){
 const [rows,audit]=await Promise.all([
  db.prepare(select+' ORDER BY owner DESC,u.active DESC,u.initials,u.email').all(),
  db.prepare("SELECT actor,action,entity_id,timestamp,before_json,after_json FROM audit_log WHERE entity_type='test-account' ORDER BY rowid DESC LIMIT 50").all()
 ]);
 return {users:(rows.results||[]).map(profile),history:(audit.results||[]).map(x=>({actor:x.actor,action:x.action,email:x.entity_id,timestamp:x.timestamp,before:x.before_json?JSON.parse(x.before_json):null,after:x.after_json?JSON.parse(x.after_json):null}))};
}
const validEmail=email=>typeof email==='string'&&email.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i.test(email);
function parseAccount(data,creating){
 const required=creating?['email','initials','role']:['email','initials','role','active','revision'];
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length!==required.length||!required.every(k=>Object.hasOwn(data,k)))return null;
 const email=typeof data.email==='string'?data.email.trim().toLowerCase():'',initials=typeof data.initials==='string'?data.initials.trim().toUpperCase():'';
 const role=typeof data.role==='string'?data.role.toLowerCase():'';
 if(!validEmail(email)||email.includes('..')||!/^([A-Z0-9]){2,4}$/.test(initials)||!roles.includes(role))return null;
 if(!creating&&(typeof data.active!=='boolean'||typeof data.revision!=='string'||! /^(initial|[a-f0-9-]{36})$/.test(data.revision)))return null;
 return {email,initials,role,active:creating?false:data.active,revision:creating?'initial':data.revision};
}
export async function accountAdmin(request,db,user){
 if(!user.superadmin)return error(403,'Nur SUPERADMIN');
 if(request.method==='GET')return reply(await list(db));
 if(!['POST','PUT'].includes(request.method))return error(405,'Methode nicht erlaubt');
 if(request.headers.get('X-Requested-With')!=='PrintPilotMini'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return error(415,'JSON-Anfrage mit Schutzheader erforderlich');
 const raw=await request.text();if(raw.length>2048)return error(413,'Anfrage zu groß');
 const creating=request.method==='POST';let data;try{data=parseAccount(JSON.parse(raw),creating)}catch{return error(422,'Ungültiges JSON')}
 if(!data)return error(422,'E-Mail, eindeutiges Kürzel (2–4 Buchstaben/Ziffern), Rolle und Kontostatus prüfen');
 const {email,initials,role,active,revision}=data;
 const existing=await read(db,email);
 if(creating&&existing)return error(409,'E-Mail-Adresse ist bereits vorhanden');
 if(!creating&&!existing)return error(404,'Benutzer nicht vorhanden');
 if(existing?.owner===1)return error(403,'SUPERADMIN-Konto ist geschützt');
 if(existing&&existing.revision!==revision)return error(409,'Konto wurde zwischenzeitlich geändert');
 const old=existing?profile(existing):null;
 if(old&&old.initials===initials&&old.role===role.toUpperCase()&&old.active===active)return reply(await list(db));
 const event=crypto.randomUUID();
 const desired={email,initials,role:role.toUpperCase(),active,superadmin:false,revision:event};
 const write=creating?
  db.prepare("INSERT OR IGNORE INTO users(email,role,initials,active) SELECT ?,?,?,0 WHERE NOT EXISTS(SELECT 1 FROM users WHERE upper(initials)=?)").bind(email,role,initials,initials):
  db.prepare("UPDATE OR IGNORE users AS u SET initials=?,role=?,active=? WHERE u.email=? AND "+version+"=? AND NOT EXISTS(SELECT 1 FROM test_superadmins s WHERE s.email=u.email) AND NOT EXISTS(SELECT 1 FROM users x WHERE upper(x.initials)=? AND x.email<>u.email)").bind(initials,role,Number(active),email,revision,initials);
 const audit=db.prepare("INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json) SELECT ?,?,?,'test-account',?,?,? WHERE changes()=1").bind(event,user.email,creating?'account-create':'account-update',email,old?JSON.stringify(old):null,JSON.stringify(desired));
 const stmts=[write,audit];
 if(!creating&&role==='display'){
  // Revoking sensitive module grants on a role downgrade prevents reactivation by
  // a future role change. Audit and change are in the same D1 transaction.
  const revokeEvent=crypto.randomUUID();
  stmts.push(db.prepare("INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json) SELECT ?,?,'user-module-role-revoke','user-module-grant',email,json_object('revision',revision,'messenger',messenger,'adressmanager',adressmanager,'toolsammlung',toolsammlung,'pdfstudio',pdfstudio),json_object('revision',revision+1,'messenger',0,'adressmanager',0,'toolsammlung',0,'pdfstudio',0) FROM test_user_module_grants WHERE email=? AND (messenger=1 OR adressmanager=1 OR toolsammlung=1 OR pdfstudio=1) AND EXISTS(SELECT 1 FROM audit_log WHERE event_id=?)").bind(revokeEvent,user.email,email,event));
  stmts.push(db.prepare("UPDATE test_user_module_grants SET messenger=0,adressmanager=0,toolsammlung=0,pdfstudio=0,revision=revision+1,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE email=? AND (messenger=1 OR adressmanager=1 OR toolsammlung=1 OR pdfstudio=1) AND EXISTS(SELECT 1 FROM audit_log WHERE event_id=?)").bind(user.email,email,revokeEvent));
 }
 const result=await db.batch(stmts);
 if(result[0].meta?.changes!==1)return error(409,'Kürzel bereits vergeben oder Konto zwischenzeitlich geändert');
 return reply(await list(db),creating?201:200);
}
