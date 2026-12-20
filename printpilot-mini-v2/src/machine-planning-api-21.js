const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
const error=(status,message)=>reply({error:message},status);
const categories=['Druck','Weiterverarbeitung','Werbetechnik','Lettershop','Sonstige'];
function date(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T12:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===v}
export async function machinePlanning(request,db,user){
 if(request.method==='GET'){
  const r=await db.prepare('SELECT m.name,p.profile,p.revision FROM machines m LEFT JOIN machine_planning p ON p.machine=m.name ORDER BY m.name').all();
  return reply({machines:r.results.map(x=>({name:x.name,revision:x.revision||0,profile:x.profile?JSON.parse(x.profile):null}))});
 }
 if(request.method!=='PUT')return error(405,'Methode nicht erlaubt');
 if(user.role!=='admin')return error(403,'Nur Administratoren verwalten Maschinen');
 if(request.headers.get('X-Requested-With')!=='PrintPilotMini'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return error(415,'Schutzheader erforderlich');
 const raw=await request.text();if(raw.length>25000)return error(413,'Anfrage zu groß');
 let d;try{d=JSON.parse(raw)}catch{return error(422,'Ungültiges JSON')}
 const p=d?.profile;
 if(typeof d?.name!=='string'||!d.name||d.name.length>120||!Number.isSafeInteger(d.revision)||d.revision<0||!p||!categories.includes(p.category)||typeof p.active!=='boolean'||!Array.isArray(p.minutes)||p.minutes.length!==7||p.minutes.some(n=>!Number.isSafeInteger(n)||n<0||n>1440)||!Array.isArray(p.blocked)||p.blocked.length>100||p.blocked.some(x=>!x||!date(x.from)||!date(x.to)||x.from>x.to||typeof x.reason!=='string'||x.reason.length>120))return error(422,'Ungültige Maschinenplanung');
 if(!await db.prepare('SELECT name FROM machines WHERE name=?').bind(d.name).first())return error(404,'Maschine nicht gefunden');
 const existing=await db.prepare('SELECT profile,revision FROM machine_planning WHERE machine=?').bind(d.name).first();
 if((existing?.revision||0)!==d.revision)return error(409,'Maschinenplanung wurde zwischenzeitlich geändert');
 const profile={category:p.category,active:p.active,minutes:p.minutes,blocked:p.blocked.map(x=>({from:x.from,to:x.to,reason:x.reason.trim()}))};
 const json=JSON.stringify(profile);
 const write=d.revision===0?db.prepare('INSERT OR IGNORE INTO machine_planning(machine,profile) VALUES(?,?)').bind(d.name,json):db.prepare('UPDATE machine_planning SET profile=?,revision=revision+1 WHERE machine=? AND revision=?').bind(json,d.name,d.revision);
 const result=await db.batch([write,db.prepare("INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json) SELECT ?,?,'machine-planning-update','machine',?,?,? WHERE changes()=1").bind(crypto.randomUUID(),user.email,d.name,existing?.profile||null,json)]);
 if(result[0].meta?.changes!==1)return error(409,'Maschinenplanung wurde zwischenzeitlich geändert');
 return reply({name:d.name,profile,revision:d.revision+1});
}
