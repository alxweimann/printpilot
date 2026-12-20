// Protected 2.1 personnel records. No medical notes or diagnoses are accepted.
const DAY=86400000;
const types=['vacation','sick','overtime','training','special'];
const activeStatus=['pending','approved'];
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow'}});
const fail=(status,error)=>reply({error},status);
const valid=(condition,message)=>{if(!condition)throw Error(message)};
function day(s){valid(typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,'Ungültiges Datum');return Date.parse(s)}
const iso=n=>new Date(n).toISOString().slice(0,10);
const yearOf=s=>Number(s.slice(0,4));
function range(from,to,max=366){const a=day(from),b=day(to);valid(b>=a&&(b-a)/DAY<max,'Ungültiger Zeitraum');return [a,b]}
function schedule(data){
 valid(Number.isInteger(data.year)&&data.year>=2000&&data.year<=2100,'Ungültiges Kalenderjahr');
 for(const k of ['entitlement','carryover'])valid(Number.isInteger(data[k])&&data[k]>=0&&data[k]<=732,'Ungültiges Urlaubskonto (halbe Tage)');
 valid(Array.isArray(data.workdays)&&data.workdays.length>=1&&data.workdays.length<=7&&new Set(data.workdays).size===data.workdays.length&&data.workdays.every(d=>Number.isInteger(d)&&d>=1&&d<=7),'Arbeitstage auswählen');
 valid(Array.isArray(data.holidays)&&data.holidays.length<=366,'Ungültige Feiertage');
 for(const h of data.holidays){day(h);valid(yearOf(h)===data.year,'Feiertage müssen im Kontojahr liegen')}
 return {year:data.year,entitlement:data.entitlement,carryover:data.carryover,workdays:[...data.workdays].sort(),holidays:[...new Set(data.holidays)].sort()};
}
export function absenceDays(from,to,half,account){
 const [a,b]=range(from,to);
 valid(typeof half==='boolean'&&(!half||a===b),'Halber Tag nur bei einem einzelnen Datum');
 valid(yearOf(from)===yearOf(to)&&yearOf(from)===account.year,'Anträge bitte pro Kalenderjahr stellen');
 const days=[];
 for(let n=a;n<=b;n+=DAY){const d=iso(n),weekday=new Date(n).getUTCDay()||7;if(account.workdays.includes(weekday)&&!account.holidays.includes(d))days.push(d)}
 valid(days.length>0,'Keine Arbeitstage im Zeitraum');
 return {days,units:half?1:days.length*2};
}
function balance(p,year){
 const a=p.accounts[year];if(!a)return null;
 const sum=status=>p.requests.filter(r=>r.year===year&&r.type==='vacation'&&r.status===status).reduce((n,r)=>n+r.units,0);
 const approved=sum('approved'),pending=sum('pending'),remaining=a.entitlement+a.carryover-approved;
 return {...a,approved,pending,remaining,available:remaining-pending};
}
const parse=row=>row?JSON.parse(row.payload):{accounts:{},requests:[]};
const rosterSql="SELECT u.email,u.initials,u.role,u.active,p.payload,p.revision FROM users u LEFT JOIN test_personnel p ON p.email=u.email";
const profile=row=>{const p=parse(row.payload?row:null);return {email:row.email,initials:row.initials,active:row.active===1,role:row.role,revision:row.revision??0,accounts:Object.values(p.accounts).map(a=>balance(p,a.year)).sort((a,b)=>b.year-a.year),requests:p.requests}};
function checkOverlap(p,days,except){valid(!p.requests.some(r=>r.id!==except&&activeStatus.includes(r.status)&&r.days.some(d=>days.includes(d))),'Zeitraum überschneidet sich mit einer Abwesenheit')}
// A single compare-and-swap per employee protects both overlap checks and balance.
export async function personnelApi(request,db,user){
 const u=new URL(request.url),base='/api/v2/personnel',admin=user.role==='admin',display=user.role==='display';
 if(request.method==='GET'){
  if(u.pathname===base+'/timeline'){
   let from=u.searchParams.get('from'),to=u.searchParams.get('to');try{range(from,to,62)}catch(e){return fail(422,e.message)}
   const rows=(await db.prepare(rosterSql+" WHERE u.active=1 AND u.role<>'display' AND p.email IS NOT NULL").all()).results||[];
   const entries=[];
   for(const row of rows)for(const r of parse(row).requests){
    if(r.status!=='approved')continue;
    for(const d of r.days)if(d>=from&&d<=to){
     const type=admin||row.email===user.email||r.type==='vacation'?r.type:'absence';
     entries.push({date:d,initials:row.initials,type,half:r.half});
    }
   }
   entries.sort((a,b)=>a.date.localeCompare(b.date)||a.initials.localeCompare(b.initials));
   return reply({entries});
  }
  if(u.pathname!==base)return fail(404,'Nicht gefunden');
  if(display)return fail(403,'Nur Timeline-Anzeige');
  const q=admin?db.prepare(rosterSql+" WHERE u.role<>'display' OR p.email IS NOT NULL ORDER BY u.active DESC,u.initials"):db.prepare(rosterSql+' WHERE u.email=?').bind(user.email);
  const rows=(await q.all()).results||[];
  return reply({admin,me:user.email,employees:rows.map(profile)});
 }
 if(request.method!=='PUT'||u.pathname!==base)return fail(405,'Methode nicht erlaubt');
 if(display)return fail(403,'Nur Timeline-Anzeige');
 if(request.headers.get('X-Requested-With')!=='PrintPilotMini'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return fail(415,'JSON-Anfrage mit Schutzheader erforderlich');
 let data;try{const raw=await request.text();if(raw.length>16000)return fail(413,'Anfrage zu groß');data=JSON.parse(raw);valid(data&&typeof data==='object'&&!Array.isArray(data),'Ungültige Daten')}catch{return fail(422,'Ungültiges JSON')}
 const email=typeof data.email==='string'?data.email.trim().toLowerCase():'';
 if(!admin&&email!==user.email)return fail(403,'Nur eigene Anträge');
 const row=await db.prepare(rosterSql+' WHERE u.email=?').bind(email).first();
 if(!row)return fail(404,'Mitarbeiter nicht vorhanden');
 if(row.active!==1||row.role==='display')return fail(409,'Mitarbeiter nicht aktiv');
 const revision=row.revision??0;
 if(data.revision!==revision)return fail(409,'Daten wurden geändert – bitte aktualisieren');
 const p=parse(row.payload?row:null),stamp=new Date().toISOString();
 try{
  if(data.action==='account'){
   if(!admin)return fail(403,'Nur Administrator');
   const a=schedule(data),old=p.accounts[a.year];
   // Once an active request exists, changing its workday basis would silently change booked leave.
   if(old&&p.requests.some(r=>r.year===a.year&&activeStatus.includes(r.status)))valid(JSON.stringify(old.workdays)===JSON.stringify(a.workdays)&&JSON.stringify(old.holidays)===JSON.stringify(a.holidays),'Arbeitstage und Feiertage bei aktiven Anträgen nicht änderbar');
   p.accounts[a.year]=a;
   valid(balance(p,a.year).available>=0,'Anspruch unterschreitet gebuchte und beantragte Urlaubstage');
  }else if(data.action==='request'){
   const type=data.type;
   valid(types.includes(type),'Ungültige Abwesenheit');
   if(!admin&&(type!=='vacation'||data.approve===true))return fail(403,'Nur eigene Urlaubsanträge erlaubt');
   valid(typeof data.approve==='boolean','Freigabestatus fehlt');
   day(data.from);day(data.to);
   const year=yearOf(data.from),a=p.accounts[year];valid(a,'Urlaubskonto / Arbeitswoche für dieses Jahr zuerst anlegen');
   const {days,units}=absenceDays(data.from,data.to,data.half,a);checkOverlap(p,days);
   if(type==='vacation')valid(balance(p,year).available>=units,'Nicht genügend Urlaubstage verfügbar');
   p.requests.push({id:crypto.randomUUID(),year,type,from:data.from,to:data.to,half:data.half,days,units,status:data.approve?'approved':'pending',createdBy:user.email,createdAt:stamp,history:[{status:data.approve?'approved':'pending',by:user.email,at:stamp}]});
  }else if(data.action==='decide'||data.action==='cancel'){
   const r=p.requests.find(r=>r.id===data.id);valid(r,'Antrag nicht vorhanden');
   if(data.action==='decide'){
    if(!admin)return fail(403,'Nur Administrator');
    valid(r.status==='pending'&&['approved','rejected'].includes(data.status),'Antrag bereits bearbeitet oder ungültiger Status');
    r.status=data.status;
   }else{
    valid(r.status==='pending'||admin&&r.status==='approved','Genehmigte Abwesenheiten nur durch Administrator stornierbar');
    r.status='cancelled';
   }
   r.history.push({status:r.status,by:user.email,at:stamp});
  }else return fail(422,'Unbekannte Aktion');
  valid(p.requests.length<=1500&&JSON.stringify(p).length<900000,'Datensatzlimit erreicht');
 }catch(e){return fail(422,e.message)}
 const payload=JSON.stringify(p);
 const result=revision===0?await db.prepare('INSERT OR IGNORE INTO test_personnel(email,payload) VALUES(?,?)').bind(email,payload).run():await db.prepare('UPDATE test_personnel SET payload=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE email=? AND revision=?').bind(payload,email,revision).run();
 if(result.meta?.changes!==1)return fail(409,'Daten wurden geändert – bitte aktualisieren');
 return reply({ok:true,revision:revision+1});
}
