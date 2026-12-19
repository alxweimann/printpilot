// Isolated 2.1 test entrypoint. NEVER use for production or the public preview.
import app from './index.js';
import {modules,settingsHtml,landingHtml} from './module-settings-ui.js';
export const TEST_HOST='printpilot-mini-v21-test.alex-weimann.workers.dev';
export const TEST_MARKER='printpilot-mini-v21-test-only-20261219';
const keys=modules.map(m=>m.id);
const headers={'cache-control':'no-store','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,'content-type':'application/json; charset=utf-8'}});
const failure=(status,error)=>reply({error},status);
const html=content=>new Response(content,{headers:{...headers,'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
const flags=row=>Object.fromEntries(keys.map(k=>[k,row[k]===1]));
const valid=state=>state&&typeof state==='object'&&Object.keys(state).length===keys.length&&keys.every(k=>typeof state[k]==='boolean')&&(!state.comments||state.production)&&(!state.purchases||state.materials);
const readConfig=db=>db.prepare('SELECT * FROM test_module_config WHERE id=1').first();
const snapshot=row=>({revision:row.revision,modules:flags(row)});
const validRow=row=>row&&Number.isSafeInteger(row.revision)&&row.revision>=1&&keys.every(k=>[0,1].includes(row[k]))&&valid(flags(row));
const prefix=(path,base)=>path===base||path.startsWith(base+'/');
function moduleFor(path){
 if(/^\/api\/v2\/jobs\/[^/]+\/comments$/.test(path))return 'comments';
 for(const [key,paths] of Object.entries({production:['/preview-21','/classic','/api/v2/jobs','/api/v2/machines','/api/v2/finishing'],materials:['/materials','/api/v2/materials'],purchases:['/purchases','/api/v2/purchases'],messenger:['/messenger','/api/v2/messenger']}))if(paths.some(base=>prefix(path,base)))return key;
 return null;
}
async function settings(request,db,user,row){
 if(!user.superadmin)return failure(403,'Nur SUPERADMIN');
 if(request.method==='GET')return reply(snapshot(row));
 if(request.method!=='PUT')return failure(405,'Methode nicht erlaubt');
 if(request.headers.get('X-Requested-With')!=='PrintPilotMini'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return failure(415,'JSON-Anfrage mit Schutzheader erforderlich');
 const raw=await request.text();if(raw.length>2048)return failure(413,'Anfrage zu groß');
 let data;try{data=JSON.parse(raw)}catch{return failure(422,'Ungültiges JSON')}
 if(!data||Object.keys(data).length!==2||!Number.isSafeInteger(data.revision)||!valid(data.modules))return failure(422,'Ungültige Module oder Modulabhängigkeiten');
 if(data.revision!==row.revision)return failure(409,'Einstellungen wurden zwischenzeitlich geändert');
 if(keys.every(k=>data.modules[k]===flags(row)[k]))return reply(snapshot(row));
 const proposed={revision:row.revision+1,modules:data.modules};
 const batch=await db.batch([
  db.prepare('UPDATE test_module_config SET production=?,comments=?,materials=?,purchases=?,messenger=?,revision=revision+1,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=1 AND revision=?').bind(...keys.map(k=>Number(data.modules[k])),user.email,row.revision),
  db.prepare("INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json) SELECT ?,?,'module-config-update','module-config','1',?,? WHERE changes()=1").bind(crypto.randomUUID(),user.email,JSON.stringify(snapshot(row)),JSON.stringify(proposed))
 ]);
 if(batch[0].meta?.changes!==1)return failure(409,'Einstellungen wurden zwischenzeitlich geändert');
 return reply(proposed);
}
export default {
 async fetch(request,env,ctx){
  const u=new URL(request.url);
  if(u.protocol!=='https:'||u.host!==TEST_HOST)return failure(404,'Nur isolierte 2.1-Test-URL');
  if(!ctx?.access||typeof ctx.access.getIdentity!=='function')return failure(403,'Cloudflare Access erforderlich');
  if(env.PRINTPILOT_TEST_ENV!==TEST_MARKER||!env.DB)return failure(503,'Isolierte Testumgebung nicht eingerichtet');
  const db=env.DB;
  try{
   const marker=await db.prepare('SELECT marker FROM printpilot_test_environment WHERE id=1').first();
   if(marker?.marker!==TEST_MARKER)return failure(503,'Falsche Testdatenbank – Zugriff verweigert');
   const identity=await ctx.access.getIdentity(),email=String(identity?.email??'').trim().toLowerCase();
   if(!email||email.length>254)return failure(403,'Zugriff verweigert');
   const found=await db.prepare('SELECT u.role,EXISTS(SELECT 1 FROM test_superadmins s WHERE s.email=u.email) AS owner FROM users u WHERE u.email=? AND u.active=1').bind(email).first();
   if(!found||!['admin','user','display'].includes(found.role))return failure(403,'Zugriff verweigert');
   const user={email,role:found.role,superadmin:found.role==='admin'&&found.owner===1};
   const row=await readConfig(db);if(!validRow(row))return failure(503,'Modulkonfiguration nicht bestätigt');
   const active=flags(row),path=u.pathname;
   if(path==='/settings')return user.superadmin?(request.method==='GET'?html(settingsHtml()):failure(405,'Methode nicht erlaubt')):failure(403,'Nur SUPERADMIN');
   if(path==='/api/v2/test/modules')return await settings(request,db,user,row);
   const target=path==='/'&&request.method==='GET'&&active.production?new Request(new URL('/preview-21',u),request):request;
   if(path==='/'&&request.method==='GET'&&!active.production)return html(landingHtml(active,user.superadmin,user.role));
   const targetPath=new URL(target.url).pathname,key=moduleFor(targetPath);
   if(targetPath.startsWith('/api/v2/')&&!key&&!['/api/v2/me','/api/v2/audit'].includes(targetPath))return failure(404,'API nicht freigegeben');
   if(key&&!active[key])return failure(403,'Modul ist deaktiviert');
   // Cross-module log can contain protected metadata. Do not expose it if any associated module is disabled.
   if(targetPath==='/api/v2/audit'&&['production','comments','materials','purchases'].some(k=>!active[k]))return failure(403,'Modulübergreifendes Protokoll eingeschränkt');
   // Do not share real test messages or runtime secrets with the experimental messenger.
   if(prefix(targetPath,'/api/v2/messenger'))return failure(503,'Messenger-Pilot: Versand nicht freigegeben');
   const response=await app.fetch(target,{DB:db},{...ctx,access:{getIdentity:async()=>({email})}});
   const outHeaders=new Headers(response.headers);for(const [k,v] of Object.entries(headers))outHeaders.set(k,v);
   if(response.headers.get('content-type')?.includes('text/html')){
    let content=await response.text();
    content=content.replace(/<a\b[^>]*\bhref="([^"]+)"[^>]*>[\s\S]*?<\/a>/gi,(link,href)=>{const k=moduleFor(href);return k&&(!active[k]||(k==='messenger'&&user.role==='display'))?'':link;});
    if(!active.comments)content=content.replace('body.append(commentsPanel(j));','/* Auftragskommentare deaktiviert. */').replace('</head>','<style>.comments-panel{display:none!important}</style></head>');
    const banner='<div style="background:#1c2a3d;color:#c5d5e9;padding:6px 14px;display:flex;gap:14px;flex-wrap:wrap;align-items:center;font:12px/1.6 system-ui,sans-serif"><span>PRINTPILOT · 2.1 TEST · Musterdaten</span><a style="color:#add0ff" href="/">Start</a>'+(user.superadmin?'<a style="color:#a6e7d4;font-weight:700" href="/settings">Modulverwaltung · SUPERADMIN</a>':'')+'</div>';
    content=content.replace(/<body\b[^>]*>/i,tag=>tag+banner);
    return new Response(content,{status:response.status,headers:outHeaders});
   }
   return new Response(response.body,{status:response.status,headers:outHeaders});
  }catch{return failure(503,'Testumgebung nicht verfügbar – Zugriff verweigert')}
 }
};
