const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
export function makeMatrixAdminHttp(service,appOrigin,db){
 return async(request,user)=>{
  if(!user?.superadmin)return reply({error:'Nur SUPERADMIN'},403);
  const u=new URL(request.url);
  if(u.origin!==appOrigin||u.pathname!=='/api/v2/test/matrix'||u.search)return reply({error:'Nicht verfügbar'},404);
  try{
   if(request.method==='GET'){
    const users=await service.roster();return reply({users:await Promise.all(users.map(async u=>({...u,devices:await service.devices(u.email)})))});
   }
   if(request.method!=='POST'||request.headers.get('origin')!==appOrigin||request.headers.get('x-requested-with')!=='PrintPilotMini'||!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return reply({error:'Anfrage verweigert'},403);
   const raw=await request.text();if(raw.length>2048)return reply({error:'Anfrage zu groß'},413);
   const data=JSON.parse(raw),keys=Object.keys(data||{}).sort().join(',');
   let invoke,target;
   if(data?.action==='reconcile'&&keys==='action'){invoke=()=>service.reconcile();target='global'}
   else if(data?.action==='reactivate'&&keys==='action,email'&&typeof data.email==='string'){invoke=()=>service.reactivate(data.email);target=data.email}
   else if(data?.action==='revoke-device'&&keys==='action,bindingId,email'&&typeof data.email==='string'&&typeof data.bindingId==='string'){invoke=()=>service.revokeDevice(data.email,data.bindingId);target=data.email}
   else return reply({error:'Ungültige Aktion'},422);
   if(target.length>254)return reply({error:'Ungültiges Konto'},422);
   // Audit intent before invoking remote administration; never store secrets.
   const event=crypto.randomUUID();
   await db.prepare("INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,after_json) VALUES(?,?,?,'matrix-admin',?,?)").bind(event,user.email,'matrix-'+data.action+'-requested',target,JSON.stringify({bindingId:data.bindingId??null})).run();
   const result=await invoke();
   await db.prepare("INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,after_json) VALUES(?,?,?,'matrix-admin',?,?)").bind(crypto.randomUUID(),user.email,'matrix-'+data.action+'-result',target,JSON.stringify({requestId:event,status:result.status})).run();
   return reply(result,['active','revoked','complete'].includes(result.status)?200:409);
  }catch{return reply({error:'Matrix-Verwaltung nicht bestätigt'},503)}
 };
}
