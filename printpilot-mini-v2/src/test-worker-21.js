// Isolated 2.1 test entrypoint. NEVER use for production or the public preview.
import app from './index.js';
import {servePdfStudio} from './pdf-studio-21.js';
import {serveTools} from './toolsammlung-21.js';
import {serveAdressManager} from './adressmanager-21.js';
import {makeMatrixTestRuntime} from '../matrix/test-runtime.mjs';
import {compactTimelineNavigation} from './compact-navigation-21.js';
import {machinePlanning} from './machine-planning-api-21.js';
import {machineTimeline} from './machine-timeline-21.js';
import {commentReads} from './comment-reads-21.js';
import {orderManagementTimeline} from './order-management-21.js';
import {personnelApi} from './personnel-api.js';
import {personnelHtml,personnelTimeline} from './personnel-ui.js';
import {periodicalsApi} from './periodicals-api.js';
import {periodicalsHtml,periodicalsTimeline} from './periodicals-ui.js';
import {accountAdmin} from './test-accounts-api.js';
import {modules,settingsHtml,usersSettingsHtml,accountsHtml,landingHtml} from './module-settings-ui.js';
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
 if(path==='/api/v2/comment-unread'||/^\/api\/v2\/jobs\/[^/]+\/comments(?:\/read)?$/.test(path))return 'comments';
 for(const [key,paths] of Object.entries({production:['/preview-21','/classic','/api/v2/jobs','/api/v2/machines','/api/v2/machine-planning','/api/v2/finishing'],materials:['/materials','/api/v2/materials'],purchases:['/purchases','/api/v2/purchases'],messenger:['/messenger','/api/v2/messenger'],periodicals:['/periodicals','/api/v2/periodicals'],personnel:['/personnel','/api/v2/personnel'],adressmanager:['/adressmanager','/api/v2/adressmanager'],toolsammlung:['/toolsammlung'],pdfstudio:['/pdf-studio','/api/v2/pdf-studio']}))if(paths.some(base=>prefix(path,base)))return key;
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
  db.prepare('UPDATE test_module_config SET production=?,comments=?,materials=?,purchases=?,messenger=?,periodicals=?,personnel=?,adressmanager=?,toolsammlung=?,pdfstudio=?,revision=revision+1,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=1 AND revision=?').bind(...keys.map(k=>Number(data.modules[k])),user.email,row.revision),
  db.prepare("INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json) SELECT ?,?,'module-config-update','module-config','1',?,? WHERE changes()=1").bind(crypto.randomUUID(),user.email,JSON.stringify(snapshot(row)),JSON.stringify(proposed))
 ]);
 if(batch[0].meta?.changes!==1)return failure(409,'Einstellungen wurden zwischenzeitlich geändert');
 return reply(proposed);
}
// The global configuration is the upper bound. Only SUPERADMIN inherits it.
const emptyGrants=()=>Object.fromEntries(keys.map(k=>[k,false]));
const effective=(global,granted,role)=>Object.fromEntries(keys.map(k=>[k,global[k]&&granted[k]&&!(['messenger','adressmanager','toolsammlung','pdfstudio'].includes(k)&&role==='display')]));
const selectRoster=`SELECT u.email,u.initials,u.role,u.active,EXISTS(SELECT 1 FROM test_superadmins s WHERE s.email=u.email) AS owner,
 g.production,g.comments,g.materials,g.purchases,g.messenger,g.periodicals,g.personnel,g.adressmanager,g.toolsammlung,g.pdfstudio,g.revision
 FROM users u LEFT JOIN test_user_module_grants g ON g.email=u.email`;
function rosterEntry(row,global){
 const owner=row.role==='admin'&&row.owner===1;
 if(row.revision!==null&&!validRow(row))throw Error('Invalid stored grants');
 const granted=owner?Object.fromEntries(keys.map(k=>[k,true])):row.revision===null?emptyGrants():flags(row);
 return {email:row.email,initials:row.initials,role:owner?'SUPERADMIN':row.role.toUpperCase(),active:row.active===1,superadmin:owner,revision:row.revision??0,modules:granted,effective:row.active===1?effective(global,granted,row.role):emptyGrants()};
}
async function roster(db,global){
 const r=await db.prepare(selectRoster+' ORDER BY u.active DESC, u.initials, u.email').all();
 return {global,users:(r.results||[]).map(row=>rosterEntry(row,global))};
}
async function userModules(request,db,user,row){
 if(!user.superadmin)return failure(403,'Nur SUPERADMIN');
 const global=flags(row);
 if(request.method==='GET')return reply(await roster(db,global));
 if(request.method!=='PUT')return failure(405,'Methode nicht erlaubt');
 if(request.headers.get('X-Requested-With')!=='PrintPilotMini'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return failure(415,'JSON-Anfrage mit Schutzheader erforderlich');
 const raw=await request.text();if(raw.length>2048)return failure(413,'Anfrage zu groß');
 let data;try{data=JSON.parse(raw)}catch{return failure(422,'Ungültiges JSON')}
 if(!data||Object.keys(data).length!==3||typeof data.email!=='string'||!Number.isSafeInteger(data.revision)||data.revision<0||!valid(data.modules))return failure(422,'Ungültige Benutzerrechte oder Modulabhängigkeiten');
 const email=data.email.trim().toLowerCase();if(!email||email.length>254)return failure(422,'Ungültige E-Mail-Adresse');
 const target=await db.prepare(selectRoster+' WHERE u.email=?').bind(email).first();
 if(!target)return failure(404,'Benutzer nicht vorhanden');
 if(target.owner===1)return failure(403,'SUPERADMIN erbt stets alle global freigeschalteten Module');
 if(target.active!==1)return failure(409,'Inaktiver Benutzer');
 if(target.role==='display'&&(data.modules.messenger||data.modules.adressmanager||data.modules.toolsammlung||data.modules.pdfstudio))return failure(422,'DISPLAY darf Messenger, AdressManager, Toolsammlung und PDF Studio nicht verwenden');
 const previous=rosterEntry(target,global);
 if(data.revision!==previous.revision)return failure(409,'Benutzerrechte wurden zwischenzeitlich geändert');
 if(keys.every(k=>data.modules[k]===previous.modules[k]))return reply(await roster(db,global));
 const eligible="EXISTS(SELECT 1 FROM users u WHERE u.email=? AND u.active=1 AND u.role=? AND NOT EXISTS(SELECT 1 FROM test_superadmins s WHERE s.email=u.email))";
 const values=keys.map(k=>Number(data.modules[k]));
 const write=previous.revision===0?
  db.prepare('INSERT OR IGNORE INTO test_user_module_grants(email,production,comments,materials,purchases,messenger,periodicals,personnel,adressmanager,toolsammlung,pdfstudio,updated_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE '+eligible).bind(email,...values,user.email,email,target.role):
  db.prepare('UPDATE test_user_module_grants SET production=?,comments=?,materials=?,purchases=?,messenger=?,periodicals=?,personnel=?,adressmanager=?,toolsammlung=?,pdfstudio=?,revision=revision+1,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE email=? AND revision=? AND '+eligible).bind(...values,user.email,email,previous.revision,email,target.role);
 const next={revision:previous.revision+1,modules:data.modules};
 const batch=await db.batch([
  write,
  db.prepare("INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json) SELECT ?,?,'user-module-update','user-module-grant',?,?,? WHERE changes()=1").bind(crypto.randomUUID(),user.email,email,JSON.stringify({revision:previous.revision,modules:previous.modules}),JSON.stringify(next))
 ]);
 if(batch[0].meta?.changes!==1)return failure(409,'Benutzerrechte wurden zwischenzeitlich geändert');
 const currentGlobal=await readConfig(db);
 if(!validRow(currentGlobal))return failure(503,'Modulkonfiguration nicht bestätigt');
 return reply(await roster(db,flags(currentGlobal)));
}
export default {
 async scheduled(_event,env,ctx){
  if(env.PRINTPILOT_TEST_ENV!==TEST_MARKER||!env.DB)return;
  const runtime=makeMatrixTestRuntime(env,'https://'+TEST_HOST);
  if(runtime)ctx.waitUntil(runtime.service.reconcile());
 },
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
   const global=flags(row),path=u.pathname;
   const matrix=makeMatrixTestRuntime(env,u.origin);
   const finishAdmin=async response=>{
    if(matrix&&request.method!=='GET'&&response.ok){
     const job=matrix.service.reconcile().catch(()=>{});
     if(typeof ctx.waitUntil==='function')ctx.waitUntil(job);else await job;
    }
    return response;
   };
   if(path==='/settings/messenger')return user.superadmin?(matrix&&request.method==='GET'?html(matrix.adminHtml()):failure(503,'Matrix-Testverwaltung nicht eingerichtet')):failure(403,'Nur SUPERADMIN');
   if(path==='/api/v2/test/matrix')return user.superadmin?(matrix?await matrix.adminHttp(request,user):failure(503,'Matrix-Testverwaltung nicht eingerichtet')):failure(403,'Nur SUPERADMIN');
   if(path==='/settings/accounts')return user.superadmin?(request.method==='GET'?html(accountsHtml()):failure(405,'Methode nicht erlaubt')):failure(403,'Nur SUPERADMIN');
   if(path==='/api/v2/test/accounts')return finishAdmin(await accountAdmin(request,db,user));
   if(path==='/settings/users')return user.superadmin?(request.method==='GET'?html(usersSettingsHtml()):failure(405,'Methode nicht erlaubt')):failure(403,'Nur SUPERADMIN');
   if(path==='/api/v2/test/user-modules')return finishAdmin(await userModules(request,db,user,row));
   if(path==='/settings')return user.superadmin?(request.method==='GET'?html(settingsHtml()):failure(405,'Methode nicht erlaubt')):failure(403,'Nur SUPERADMIN');
   if(path==='/api/v2/test/modules')return finishAdmin(await settings(request,db,user,row));
   const grant=user.superadmin?null:await db.prepare('SELECT * FROM test_user_module_grants WHERE email=?').bind(email).first();
   if(grant&&!validRow(grant))return failure(503,'Benutzerrechte nicht bestätigt');
   const active=user.superadmin?global:effective(global,grant?flags(grant):emptyGrants(),user.role);
   if(prefix(path,'/pdf-studio')||prefix(path,'/api/v2/pdf-studio')){
    if(!active.pdfstudio||user.role==='display')return failure(403,'PDF Studio nicht freigeschaltet');
    return await servePdfStudio(request,env,user);
   }
   if(prefix(path,'/toolsammlung')){
    if(!active.toolsammlung||user.role==='display')return failure(403,'Toolsammlung nicht freigeschaltet');
    return await serveTools(request,db,user);
   }
   if(path==='/adressmanager/locked')return await serveAdressManager(request,env);
   if(prefix(path,'/adressmanager')||prefix(path,'/api/v2/adressmanager')){
    if(!active.adressmanager||user.role==='display')return failure(403,'AdressManager nicht freigeschaltet');
    return await serveAdressManager(request,env);
   }
   if(path==='/messenger'||path==='/matrix-login'||prefix(path,'/api/matrix')||prefix(path,'/matrix-assets')){
    if(!active.messenger||user.role==='display')return failure(403,'Messenger nicht freigeschaltet');
    if(matrix){
     if(prefix(path,'/api/matrix'))return matrix.http(request,{access:{getIdentity:async()=>({...identity,email})}});
     if(prefix(path,'/matrix-assets'))return matrix.asset(request);
     return request.method==='GET'?matrix.shell():failure(405,'Methode nicht erlaubt');
    }
    if(path!=='/messenger')return failure(503,'Matrix-Test noch nicht eingerichtet');
   }
   const target=path==='/'&&request.method==='GET'&&active.production?new Request(new URL('/preview-21',u),request):request;
   if(path==='/'&&request.method==='GET'&&!active.production)return html(landingHtml(active,user.superadmin,user.role));
   const targetPath=new URL(target.url).pathname,key=moduleFor(targetPath);
   if(targetPath.startsWith('/api/v2/')&&!key&&!['/api/v2/me','/api/v2/audit'].includes(targetPath))return failure(404,'API nicht freigegeben');
   if(key&&!active[key])return failure(403,global[key]?'Modul für dieses Konto nicht freigeschaltet':'Modul ist deaktiviert');
   // Cross-module log can contain protected metadata. Do not expose it if any associated module is disabled.
   if(targetPath==='/api/v2/audit'&&['production','comments','materials','purchases'].some(k=>!active[k]))return failure(403,'Modulübergreifendes Protokoll eingeschränkt');
   if(targetPath==='/api/v2/audit'&&request.method==='GET'&&!user.superadmin){
    if(user.role!=='admin')return failure(403,'Nur Administrator');
    const events=await db.prepare("SELECT event_id,timestamp,actor,action,entity_type,entity_id FROM audit_log WHERE entity_type NOT IN ('module-config','user-module-grant','test-account','matrix-admin') ORDER BY timestamp DESC LIMIT 100").all();
    return reply({events:events.results||[]});
   }
   if(targetPath==='/api/v2/comment-unread'||/^\/api\/v2\/jobs\/[^/]+\/comments\/read$/.test(targetPath))return await commentReads(target,db,user);
   if(targetPath==='/api/v2/machine-planning')return await machinePlanning(target,db,user);
   if(prefix(targetPath,'/api/v2/personnel'))return await personnelApi(target,db,user);
   if(targetPath==='/personnel')return user.role==='display'?failure(403,'Nur Timeline-Anzeige'):request.method==='GET'?html(personnelHtml()):failure(405,'Methode nicht erlaubt');
   if(prefix(targetPath,'/api/v2/periodicals'))return await periodicalsApi(target,db,user);
   if(targetPath==='/periodicals')return request.method==='GET'?html(periodicalsHtml()):failure(405,'Methode nicht erlaubt');
   if(targetPath==='/classic')return failure(404,'Nur Timeline verfügbar');
   // Do not share real test messages or runtime secrets with the experimental messenger.
   if(prefix(targetPath,'/api/v2/messenger'))return failure(503,'Messenger-Pilot: Versand nicht freigegeben');
   const jobEdit=targetPath.match(/^\/api\/v2\/jobs\/([^/]+)$/);
   if(jobEdit&&target.method==='PUT'&&user.role==='admin'){
    const raw=await target.clone().text();if(raw.length>25000)return failure(413,'Anfrage zu groß');
    let body;try{body=JSON.parse(raw)}catch{return failure(422,'Ungültiges JSON')}
    const stored=await db.prepare('SELECT payload,revision FROM jobs WHERE id=?').bind(decodeURIComponent(jobEdit[1])).first();
    if(stored&&body?.revision===stored.revision){const existing=JSON.parse(stored.payload).steps||[];
     if(!Array.isArray(body.steps)||existing.some((step,index)=>body.steps[index]!==step))return failure(409,'Bestehende Verarbeitungsschritte müssen wegen der gespeicherten Abhakungen erhalten bleiben');
    }
   }
   const response=await app.fetch(target,{DB:db},{...ctx,access:{getIdentity:async()=>({email})}});
   const outHeaders=new Headers(response.headers);for(const [k,v] of Object.entries(headers))outHeaders.set(k,v);
   if(response.headers.get('content-type')?.includes('text/html')){
    let content=await response.text();
    if(targetPath==='/preview-21')content=machineTimeline(orderManagementTimeline(personnelTimeline(periodicalsTimeline(content,active.periodicals),active.personnel,user.role!=='display'),user.role,active.comments),user.role);
    if(targetPath==='/preview-21'&&active.adressmanager&&user.role!=='display')content=content.replace('</div></div>\n<div class="notice"','<a class="btn material-link" href="/adressmanager/">AdressManager</a></div></div>\n<div class="notice"');
    if(targetPath==='/preview-21'&&active.toolsammlung&&user.role!=='display')content=content.replace('</div></div>\n<div class="notice"','<a class="btn material-link" href="/toolsammlung/">Toolsammlung</a></div></div>\n<div class="notice"');
    if(targetPath==='/preview-21'&&active.pdfstudio&&user.role!=='display')content=content.replace('</div></div>\n<div class="notice"','<a class="btn material-link" href="/pdf-studio/">PDF Studio</a></div></div>\n<div class="notice"');
    content=content.replace(/<a\b[^>]*\bhref="([^"]+)"[^>]*>[\s\S]*?<\/a>/gi,(link,href)=>{const k=moduleFor(href);return k&&(!active[k]||(['messenger','adressmanager','toolsammlung','pdfstudio'].includes(k)&&user.role==='display'))?'':link;});
    if(!active.comments)content=content.replace('body.append(commentsPanel(j));','/* Auftragskommentare deaktiviert. */').replace('</head>','<style>.comments-panel{display:none!important}</style></head>');
    const banner='<div style="background:#1c2a3d;color:#c5d5e9;padding:6px 14px;display:flex;gap:14px;flex-wrap:wrap;align-items:center;font:12px/1.6 system-ui,sans-serif"><span>PRINTPILOT · 2.1 TEST · Musterdaten</span><a style="color:#add0ff" href="/">Start</a>'+(user.superadmin?'<a style="color:#a6e7d4;font-weight:700" href="/settings">Modulverwaltung · SUPERADMIN</a>':'')+'</div>';
    if(targetPath==='/preview-21')content=compactTimelineNavigation(content,user.superadmin);
    else content=content.replace(/<body\b[^>]*>/i,tag=>tag+banner);
    return new Response(content,{status:response.status,headers:outHeaders});
   }
   return new Response(response.body,{status:response.status,headers:outHeaders});
  }catch{return failure(503,'Testumgebung nicht verfügbar – Zugriff verweigert')}
 }
};

