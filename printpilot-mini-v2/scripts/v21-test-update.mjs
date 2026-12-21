// Update ONLY the previously verified 2.1 test Worker and add the dedicated
// test-only grants table if absent. Never seed or alter the owner/Access policies.
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
const W='printpilot-mini-v21-test',D='printpilot-mini-v21-test-d1',HOST=W+'.alex-weimann.workers.dev',MARK='printpilot-mini-v21-test-only-20261219';
const ID='395b5ff0-a1cc-4b04-b8bb-560672808e02',WORKER='763ba3e39c11497cb2476c4e19a6d69b';
const account=process.env.CLOUDFLARE_ACCOUNT_ID||'',token=process.env.CLOUDFLARE_API_TOKEN||'',access=process.env.CF_PRINTPILOT_ACCESS_TOKEN||'',owner=(process.env.PP21_SUPERADMIN_EMAIL||'').trim().toLowerCase();
function ensure(value,message){if(!value)throw Error(message)}
ensure(process.env.GITHUB_REF==='refs/heads/feature/printpilot-mini-v2-1','Wrong branch: no operations');
ensure(/^[a-f0-9]{32}$/i.test(account)&&token&&access&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner),'Missing deployment or owner configuration');
const root='https://api.cloudflare.com/client/v4/accounts/'+account;
async function api(path,{credential=token,method='GET',body}={}){
 const res=await fetch(root+path,{method,headers:{Authorization:'Bearer '+credential,Accept:'application/json','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const data=await res.json().catch(()=>({}));
 ensure(res.ok&&data.success,'Cloudflare '+method+' '+path.split('?')[0].replace(/[a-f0-9-]{32,36}/gi,'[id]')+' HTTP '+res.status);
 return data;
}
async function list(path,credential){
 let all=[];
 for(let page=1;page<=50;page++){
  const d=await api(path+(path.includes('?')?'&':'?')+'per_page=100&page='+page,{credential});
  ensure(Array.isArray(d.result),'List response invalid');all.push(...d.result);
  const info=d.result_info||{};
  if(info.total_pages!==undefined? page>=Number(info.total_pages):info.total_count!==undefined?all.length>=Number(info.total_count):d.result.length<100)return all;
  if(!d.result.length)return all;
 }
 throw Error('List pagination limit reached');
}
async function verify(){
 const [worker,db,settings,apps]=await Promise.all([
  api('/workers/workers/'+WORKER),api('/d1/database/'+ID),api('/workers/scripts/'+W+'/settings'),list('/access/apps',access)
 ]);
 const w=worker.result,d=db.result,bindings=settings.result?.bindings;
 ensure(w?.name===W&&w.id===WORKER&&w.subdomain?.enabled===true&&w.subdomain?.previews_enabled===false,'Exact test worker or route not verified');
 ensure(d?.name===D&&d.uuid===ID&&d.jurisdiction==='eu','Exact test database not verified');
 ensure(Array.isArray(bindings)&&bindings.some(b=>b.name==='DB'&&b.type==='d1'&&b.id===ID)&&bindings.some(b=>b.name==='PRINTPILOT_TEST_ENV'&&b.text===MARK),'Binding mismatch');
 // The generated combined entrypoint retains the actual Access context.
 // A later Matrix configuration must not be overwritten by this legacy updater.
 ensure(bindings.every(b=>['DB','PRINTPILOT_TEST_ENV'].includes(b.name)),'Additional Worker bindings present; use a purpose-built combined deployment, no mutation');
 const matches=apps.filter(a=>a.name===W+' - Cloudflare Workers');
 ensure(matches.length===1,'Test access app missing/ambiguous');
 const app=(await api('/access/apps/'+matches[0].id,{credential:access})).result;
 ensure(Array.isArray(app.destinations)&&app.destinations.length===1&&app.destinations[0].type==='worker'&&app.destinations[0].worker_id===WORKER,'Test access destination mismatch');
 const policies=await list('/access/apps/'+app.id+'/policies',access);
 ensure(policies.length===1&&policies[0].decision==='allow'&&policies[0].include?.length===1&&policies[0].include[0]?.email?.email?.toLowerCase()===owner&&!policies[0].exclude?.length,'Single-owner policy not verified');
 const q=(await api('/d1/database/'+ID+'/query',{method:'POST',body:{sql:"SELECT marker,(SELECT count(*) FROM users) AS users,(SELECT count(*) FROM test_superadmins) AS superadmins,(SELECT count(*) FROM users u JOIN test_superadmins s ON s.email=u.email WHERE u.email=? AND u.active=1 AND u.role='admin') AS owner,(SELECT revision FROM test_module_config WHERE id=1) AS revision FROM printpilot_test_environment WHERE id=1",params:[owner]}})).result?.[0]?.results?.[0];
 ensure(q?.marker===MARK&&Number.isSafeInteger(q.users)&&q.users>=1&&q.superadmins===1&&q.owner===1&&q.revision>=1,'Test DB marker/single owner/config not verified');
}
async function schemaQuery(sql){
 const result=(await api('/d1/database/'+ID+'/query',{method:'POST',body:{sql}})).result;
 ensure(Array.isArray(result)&&result.length===1&&result[0].success===true,'Test-only grants schema operation failed');
 return result[0].results||[];
}
async function ensureUserGrantsSchema(){
 // This is called only after verify() and smoke(): fixed Worker/D1 IDs, marker,
 // EU database, exact single SUPERADMIN and Access destination have been checked.
 const existing=await schemaQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='test_user_module_grants'");
 if(!existing.length){
  const ddl=fs.readFileSync('scripts/v21-test-user-modules.sql','utf8');
  await schemaQuery(ddl);
  console.log('Created test-only user grants table on verified isolated D1. No user or module data changed.');
 }
 for(const table of ['test_module_config','test_user_module_grants']){
  const columns=await schemaQuery('PRAGMA table_info('+table+')');
  ensure(columns.length>0,'Missing protected test schema');
  if(!columns.some(c=>c.name==='pdfstudio')){
   const initial=table==='test_module_config'?1:0;
   await schemaQuery('ALTER TABLE '+table+' ADD COLUMN pdfstudio INTEGER NOT NULL DEFAULT '+initial+' CHECK(pdfstudio IN (0,1))');
  }
  for(const name of ['periodicals','personnel','adressmanager','toolsammlung'])if(!columns.some(c=>c.name===name))await schemaQuery('ALTER TABLE '+table+' ADD COLUMN '+name+' INTEGER NOT NULL DEFAULT 0 CHECK('+name+' IN (0,1))');
 }
 await schemaQuery(fs.readFileSync('scripts/v21-test-periodicals.sql','utf8'));
 await schemaQuery(fs.readFileSync('scripts/v21-test-personnel.sql','utf8'));
 await schemaQuery(fs.readFileSync('scripts/v21-test-comment-reads.sql','utf8'));
 await schemaQuery(fs.readFileSync('scripts/v21-test-machine-planning.sql','utf8'));
 await schemaQuery(fs.readFileSync('scripts/v21-test-tools.sql','utf8'));
 const columns=await schemaQuery('PRAGMA table_info(test_user_module_grants)');
 const names=['email','production','comments','materials','purchases','messenger','periodicals','personnel','adressmanager','toolsammlung','pdfstudio','revision','updated_at','updated_by'];
 ensure(columns.length===names.length&&names.every(name=>columns.some(c=>c.name===name))&&columns[0]?.pk===1,'Test-only grants table columns do not match');
 const q=await schemaQuery('SELECT count(*) AS n FROM test_user_module_grants');
 ensure(Number.isSafeInteger(q[0]?.n)&&q[0].n>=0,'Test-only grants table could not be verified');
}
async function smoke(extra=[]){
 for(let retry=0;retry<6;retry++){
  let ok=true;
  for(const path of ['/','/preview-21','/settings','/settings/users','/settings/accounts','/materials','/purchases','/messenger','/api/v2/test/modules','/api/v2/test/user-modules','/api/v2/test/accounts','/api/v2/jobs','/api/v2/materials','/api/v2/purchases','/api/v2/messenger','/periodicals','/api/v2/periodicals','/personnel','/api/v2/personnel','/adressmanager/','/api/v2/adressmanager/access','/toolsammlung/','/toolsammlung/download/qr','/toolsammlung/install/qr','/pdf-studio/','/pdf-studio/app.js','/api/v2/pdf-studio/access',...extra]){
   const res=await fetch('https://'+HOST+path,{redirect:'manual',headers:{'CF-Access-Authenticated-User-Email':'spoof@example.test','CF-Access-Jwt-Assertion':'invalid-test-token'}});
   if(![302,303,307,308,401,403].includes(res.status)){ok=false;break}
   if([302,303,307,308].includes(res.status)){const h=res.headers.get('location');if(!h){ok=false;break}const u=new URL(h,'https://'+HOST);if(u.protocol!=='https:'||!u.hostname.endsWith('.cloudflareaccess.com')){ok=false;break}}
  }
  if(ok)return;
  await new Promise(r=>setTimeout(r,5000));
 }
 throw Error('Anonymous protection smoke failed');
}
async function main(){
 await verify();await smoke();
 console.log('Verified exact existing isolated worker, EU D1, binding, single-owner Access and anonymous protection. No old resources targeted.');
 // Build before any database mutation. This entry embeds only reviewed local
 // artifacts without using Cloudflare's static-assets router (ctx.access).
 for(const args of [['ci','--prefix','adressmanager','--ignore-scripts','--no-audit','--no-fund'],['run','--prefix','adressmanager','build:protected']]){
  const build=spawnSync('npm',args,{stdio:'inherit',env:process.env});
  ensure(!build.error&&build.status===0,'AdressManager protected build failed');
 }
 ensure(fs.existsSync('adressmanager/dist-protected/worker-entry.mjs'),'Protected entrypoint missing');
 await ensureUserGrantsSchema();
 const config={name:W,main:'adressmanager/dist-protected/worker-entry.mjs',compatibility_date:'2026-11-08',workers_dev:true,preview_urls:false,vars:{PRINTPILOT_TEST_ENV:MARK},d1_databases:[{binding:'DB',database_name:D,database_id:ID,migrations_dir:'migrations'}]};
 const file='wrangler-v21-test-update.generated.json';fs.writeFileSync(file,JSON.stringify(config,null,2),{flag:'wx'});
 try{
  const result=spawnSync('npx',['--no-install','wrangler','deploy','--config',file],{stdio:'inherit',env:process.env});
  ensure(!result.error&&result.status===0,'Wrangler deploy failed');
  const assets=fs.readdirSync('adressmanager/dist-protected/adressmanager/assets').map(name=>'/adressmanager/assets/'+name);
  await verify();await ensureUserGrantsSchema();await smoke(['/adressmanager/AdressManager_InDesign.jsx',...assets]);
  console.log('Updated protected 2.1 worker and reverified Access and test-only grants schema. No reseed or roster/policy change performed.');
 }catch(e){
  await api('/workers/scripts/'+W+'/subdomain',{method:'POST',body:{enabled:false,previews_enabled:false}});
  throw Error('Isolated test URL disabled after deployment verification failure: '+e.message);
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1});

