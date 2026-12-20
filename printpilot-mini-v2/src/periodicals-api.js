import {generatePeriodicals} from './periodicals.js';
const kinds=['delivery','proof','completion'];
const DAY=86400000;
const date=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)throw Error('Ungültiges Datum');return Date.parse(s)};
const monday=s=>{if(new Date(date(s)).getUTCDay()!==1)throw Error('Start muss Montag sein');return s};
const text=(s,max,required=false)=>{if(typeof s!=='string'||s.length>max||required&&!s.trim())throw Error('Ungültiger Text');return s.trim()};
const time=s=>{if(typeof s!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(s))throw Error('Ungültige Uhrzeit');return s};
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const error=(status,message)=>reply({error:message},status);
const rules=(data,id)=>{const s={id,anchorMonday:monday(data.anchorMonday),intervalWeeks:data.intervalWeeks};for(const k of kinds){const r=data[k];if(!r)throw Error('Termin fehlt');s[k]={weekday:r.weekday,weekOffset:r.weekOffset,time:time(r.time)}}generatePeriodicals(s,s.anchorMonday,s.anchorMonday);return s};
function metadata(data){return {name:text(data.name,150,true),customer:text(data.customer,150),notes:text(data.notes,1000),holidays:[...new Set((Array.isArray(data.holidays)?data.holidays:[]).map(d=>{date(d);return d}))].sort()}}
function occurrences(s,from,to){
 const lo=date(from),hi=date(to);if(hi<lo||hi-lo>366*DAY)throw Error('Ungültiger Zeitraum');
 const map=new Map();
 for(let i=0;i<s.segments.length;i++){
  const segment=s.segments[i],next=s.segments[i+1]?.anchorMonday;
  for(const item of generatePeriodicals(segment,from,to,s.holidays)){
   if(next&&item.anchor>=next||s.endBefore&&item.anchor>=s.endBefore)continue;
   map.set(item.anchor,item);
  }
 }
 for(const [anchor,override] of Object.entries(s.overrides)){
  map.delete(anchor);
  if(s.endBefore&&anchor>=s.endBefore||override.skipped)continue;
  if(override.milestones.some(m=>m.date>=from&&m.date<=to))map.set(anchor,{id:s.id+':'+anchor,seriesId:s.id,anchor,milestones:override.milestones.map(m=>({...m,holiday:s.holidays.includes(m.date),blocksCapacity:false})),status:override.status});
 }
 return [...map.values()].filter(i=>!s.paused).map(i=>({...i,name:s.name,customer:s.customer,status:i.status||{},milestones:i.milestones.map(m=>({...m,done:!!(i.status||{})[m.kind]}))})).sort((a,b)=>a.anchor.localeCompare(b.anchor));
}
function issue(s,anchor){
 monday(anchor);
 const o=s.overrides[anchor];if(o)return o;
 const i=s.segments.findLastIndex(r=>r.anchorMonday<=anchor);
 if(i<0||s.endBefore&&anchor>=s.endBefore)throw Error('Ausgabe nicht vorhanden');
 const r=s.segments[i];
 if((date(anchor)-date(r.anchorMonday))%(r.intervalWeeks*7*DAY)!==0)throw Error('Ausgabe nicht vorhanden');
 const item=generatePeriodicals(r,anchor,new Date(date(anchor)+90*DAY).toISOString().slice(0,10)).find(x=>x.anchor===anchor);
 if(!item)throw Error('Ausgabe nicht vorhanden');
 return {milestones:item.milestones,status:{},skipped:false};
}
function cleanMilestones(items){
 if(!Array.isArray(items)||items.length!==3)throw Error('Drei Termine erforderlich');
 const result=kinds.map((kind,i)=>{const m=items[i];if(m?.kind!==kind)throw Error('Ungültiger Termin');date(m.date);return {kind,date:m.date,time:time(m.time)}});
 for(let i=1;i<3;i++)if(result[i].date+'T'+result[i].time<result[i-1].date+'T'+result[i-1].time)throw Error('Terminreihenfolge ungültig');
 return result;
}
const decode=row=>({...JSON.parse(row.payload),id:row.id,revision:row.revision,changedBy:row.changed_by,changedAt:row.changed_at});
export async function periodicalsApi(request,db,user){
 const u=new URL(request.url),path=u.pathname,base='/api/v2/periodicals';
 const admin=user.role==='admin',canWrite=admin||user.role==='user';
 if(request.method==='GET'){
  try{
   const rows=(await db.prepare('SELECT * FROM test_periodicals ORDER BY id').all()).results.map(decode);
   if(path===base)return reply({series:rows,canEdit:admin,canUpdateStatus:canWrite});
   if(path===base+'/timeline'){
    const from=u.searchParams.get('from'),to=u.searchParams.get('to');
    if(date(to)<date(from)||date(to)-date(from)>366*DAY)throw Error('Ungültiger Zeitraum');
    return reply({issues:rows.flatMap(s=>occurrences(s,from,to)),canEdit:admin,canUpdateStatus:canWrite});
   }
   if(path===base+'/issue'){
    const s=rows.find(s=>s.id===u.searchParams.get('id'));if(!s)return error(404,'Serie nicht vorhanden');
    return reply({series:s,issue:issue(s,u.searchParams.get('anchor')),canEdit:admin,canUpdateStatus:canWrite});
   }
   return error(404,'Nicht gefunden');
  }catch(e){return error(422,e.message)}
 }
 if(!canWrite)return error(403,'Nur Lesezugriff');
 if(request.headers.get('X-Requested-With')!=='PrintPilotMini'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return error(415,'JSON-Anfrage mit Schutzheader erforderlich');
 if(path!==base||!['POST','PUT'].includes(request.method))return error(405,'Methode nicht erlaubt');
 let data;try{const raw=await request.text();if(raw.length>64000)return error(413,'Anfrage zu groß');data=JSON.parse(raw);if(!data||typeof data!=='object')throw Error('Ungültige Daten')}catch{return error(422,'Ungültiges JSON')}
 try{
  if(request.method==='POST'){
   if(!admin)return error(403,'Nur Administrator');
   const id=crypto.randomUUID(),s={id,...metadata(data),segments:[rules(data,id)],overrides:{},paused:false,endBefore:null};
   await db.prepare('INSERT INTO test_periodicals(id,payload,changed_by) VALUES(?,?,?)').bind(id,JSON.stringify(s),user.email).run();
   return reply({series:{...s,revision:1}},201);
  }
  const row=await db.prepare('SELECT * FROM test_periodicals WHERE id=?').bind(data.id??'').first();if(!row)return error(404,'Serie nicht vorhanden');
  const s=decode(row);if(data.revision!==s.revision)return error(409,'Serie wurde geändert; bitte neu laden');
  if(data.action==='status'){
   const o=issue(s,data.anchor);
   if(![...kinds,'approval'].includes(data.kind)||typeof data.done!=='boolean')throw Error('Ungültiger Status');
   if(o.skipped||s.paused||s.endBefore&&data.anchor>=s.endBefore)throw Error('Ausgabe ist nicht aktiv');
   o.status={...o.status,[data.kind]:data.done?{by:user.email,at:new Date().toISOString()}:null};s.overrides[data.anchor]=o;
  }else{
   if(!admin)return error(403,'Nur Administrator');
   if(data.action==='edit'){
    const r=rules(data,s.id);
    if(data.scope==='future'){
     issue(s,r.anchorMonday);s.segments=s.segments.filter(seg=>seg.anchorMonday<r.anchorMonday).concat(r);
    }else if(data.scope==='all'){s.segments=[r]}else throw Error('Ungültiger Serienumfang');
    Object.assign(s,metadata(data));
   }else if(data.action==='issue'){
    const o=issue(s,data.anchor);
    o.milestones=cleanMilestones(data.milestones);s.overrides[data.anchor]=o;
   }else if(data.action==='skip'){
    if(typeof data.skipped!=='boolean')throw Error('Ungültige Einstellung');
    const o=issue(s,data.anchor);o.skipped=data.skipped;s.overrides[data.anchor]=o;
   }else if(data.action==='pause'){
    if(typeof data.paused!=='boolean')throw Error('Ungültige Einstellung');s.paused=data.paused;
   }else if(data.action==='end'){
    s.endBefore=data.endBefore===null?null:monday(data.endBefore);
   }else throw Error('Ungültige Aktion');
  }
  if(Object.keys(s.overrides).length>2500||JSON.stringify(s).length>900000)throw Error('Serienlimit erreicht');
  const result=await db.prepare('UPDATE test_periodicals SET payload=?,revision=revision+1,changed_by=?,changed_at=CURRENT_TIMESTAMP WHERE id=? AND revision=?').bind(JSON.stringify(s),user.email,s.id,row.revision).run();
  if(result.meta?.changes!==1)return error(409,'Serie wurde geändert; bitte neu laden');
  return reply({series:{...s,revision:row.revision+1}});
 }catch(e){return error(422,e.message)}
}
