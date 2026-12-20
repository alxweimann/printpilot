const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
export async function commentReads(request,db,user){
 if(user.role==='display')return reply({error:'Persönlicher Lesestatus nur für Mitarbeiter'},403);
 const path=new URL(request.url).pathname;
 if(path==='/api/v2/comment-unread'&&request.method==='GET'){
  const rows=await db.prepare("SELECT c.job_id,COUNT(*) AS count FROM job_comments c JOIN jobs j ON j.id=c.job_id WHERE c.actor<>? AND NOT EXISTS(SELECT 1 FROM job_comment_reads r WHERE r.email=? AND r.comment_id=c.id) GROUP BY c.job_id").bind(user.email,user.email).all();
  return reply({unread:rows.results||[]});
 }
 const m=path.match(/^\/api\/v2\/jobs\/([^/]+)\/comments\/read$/);
 if(!m||request.method!=='POST')return reply({error:'Methode nicht erlaubt'},405);
 if(request.headers.get('X-Requested-With')!=='PrintPilotMini'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return reply({error:'Schutzheader erforderlich'},415);
 const id=decodeURIComponent(m[1]);if(!id||id.length>40)return reply({error:'Ungültiger Auftrag'},422);
 const raw=await request.text();if(raw.length>25000)return reply({error:'Anfrage zu groß'},413);
 let data;try{data=JSON.parse(raw)}catch{return reply({error:'Ungültiges JSON'},422)}
 if(!Array.isArray(data?.ids)||data.ids.length>500||data.ids.some(x=>typeof x!=='string'||x.length>64||!x))return reply({error:'Ungültige Kommentar-IDs'},422);
 if(!await db.prepare('SELECT id FROM jobs WHERE id=?').bind(id).first())return reply({error:'Auftrag nicht gefunden'},404);
 // Only IDs actually returned by the comments endpoint are acknowledged; a later comment stays unread.
 const ids=[...new Set(data.ids)];
 for(let i=0;i<ids.length;i+=75){
  const chunk=ids.slice(i,i+75);
  await db.prepare('INSERT OR IGNORE INTO job_comment_reads(email,comment_id) SELECT ?,c.id FROM job_comments c WHERE c.job_id=? AND c.actor<>? AND c.id IN ('+chunk.map(()=>'?').join(',')+')').bind(user.email,id,user.email,...chunk).run();
 }
 return reply({ok:true});
}
