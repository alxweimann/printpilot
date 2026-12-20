// Pure date-only scheduling. No automatic holiday moves or machine reservations.
const DAY=86400000;
function date(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('Ungültiges Datum');const d=new Date(s+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==s)throw Error('Ungültiges Datum');return +d}
const iso=n=>new Date(n).toISOString().slice(0,10);
const kinds=['delivery','proof','completion'];
export function generatePeriodicals(series,from,to,holidays=[]){
 const start=date(series.anchorMonday),lo=date(from),hi=date(to);
 if(new Date(start).getUTCDay()!==1||!Number.isInteger(series.intervalWeeks)||series.intervalWeeks<1||series.intervalWeeks>52||hi<lo||hi-lo>366*DAY)throw Error('Ungültiger Serienzeitraum');
 if(typeof series.id!=='string'||!series.id)throw Error('Serien-ID fehlt');
 const rules=kinds.map(kind=>{const r=series[kind];if(!r||!Number.isInteger(r.weekday)||r.weekday<1||r.weekday>7||!Number.isInteger(r.weekOffset)||r.weekOffset<0||r.weekOffset>12||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time))throw Error('Ungültiger Termin: '+kind);return {...r,kind,offset:r.weekOffset*7+r.weekday-1}});
 for(let i=1;i<rules.length;i++)if(rules[i].offset<rules[i-1].offset||rules[i].offset===rules[i-1].offset&&rules[i].time<rules[i-1].time)throw Error('Terminreihenfolge ungültig');
 const holidaySet=new Set(holidays.map(h=>iso(date(h))));
 const step=series.intervalWeeks*7*DAY,result=[];
 const first=Math.max(0,Math.ceil((lo-start-rules[2].offset*DAY)/step));
 for(let n=first;start+n*step<=hi;n++){
  const anchor=start+n*step;
  const milestones=rules.map(r=>{const day=iso(anchor+r.offset*DAY);return {kind:r.kind,date:day,time:r.time,holiday:holidaySet.has(day),blocksCapacity:false}});
  if(milestones.some(m=>date(m.date)>=lo&&date(m.date)<=hi))result.push({id:series.id+':'+iso(anchor),seriesId:series.id,anchor:iso(anchor),milestones});
 }
 return result;
}
