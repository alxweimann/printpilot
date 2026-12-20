// One-time, fail-closed bootstrap. Only fixed new resource names; never reuse an existing DB by name.
// Run via the dedicated branch-gated Action. Never print tokens, identities or full API responses.
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
const W='printpilot-mini-v21-test',D='printpilot-mini-v21-test-d1',HOST=W+'.alex-weimann.workers.dev',MARK='printpilot-mini-v21-test-only-20261219';
const OLD_APP='printpilot-mini-v2-staging - Cloudflare Workers',NEW_APP=W+' - Cloudflare Workers';
const account=process.env.CLOUDFLARE_ACCOUNT_ID||'',token=process.env.CLOUDFLARE_API_TOKEN||'',access=process.env.CF_PRINTPILOT_ACCESS_TOKEN||'';
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const workerId=s=>typeof s==='string'&&/^[a-f0-9]{32}$/i.test(s);
function ensure(v,msg){if(!v)throw Error(msg)}
ensure(process.env.GITHUB_REF==='refs/heads/feature/printpilot-mini-v2-1','Wrong branch: no operations');
ensure(/^[a-f0-9]{32}$/i.test(account)&&token&&access,'Missing existing Cloudflare deployment/Access credentials');
const root='https://api.cloudflare.com/client/v4/accounts/'+account;
async function api(path,{credential=token,method='GET',body}={}){
 const r=await fetch(root+path,{method,headers:{Authorization:'Bearer '+credential,Accept:'application/json','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const d=await r.json().catch(()=>({}));
 if(!r.ok||!d.success){
  const codes=(d.errors||[]).map(x=>x.code).filter(x=>typeof x==='number').join(',');
  throw Error('Cloudflare '+method+' '+path.split('?')[0].replace(/[a-f0-9-]{32,36}/gi,'[id]')+' HTTP '+r.status+(codes?' (codes '+codes+')':''));
 }
 return d;
}
async function list(path,credential=token,perPage=100){
 let all=[];
 for(let page=1;page<=50;page++){
  const d=await api(path+(path.includes('?')?'&':'?')+'per_page='+perPage+'&page='+page,{credential});
  ensure(Array.isArray(d.result),'List response not verifiable');all.push(...d.result);
  const info=d.result_info||{};
  if(info.total_pages!==undefined){if(page>=Number(info.total_pages))return all}
  else if(info.total_count!==undefined){if(all.length>=Number(info.total_count))return all}
  else if(d.result.length<perPage)return all;
  if(!d.result.length)return all;
 }
 throw Error('List pagination limit reached; no further changes');
}
async function accessBaseline(){
 const apps=await list('/access/apps',access),old=apps.filter(a=>a.name===OLD_APP);
 ensure(old.length===1,'Existing 2.0 Access baseline is not unambiguous');
 ensure(!apps.some(a=>a.name===NEW_APP||a.domain===HOST||(a.destinations||[]).some(d=>d.uri===HOST)),'New Access app already exists; refuse reuse');
 const linked=await list('/access/apps/'+encodeURIComponent(old[0].id)+'/policies',access);
 const names=['Cloudflare account members','PrintPilot – Anzeige'];
 ensure(linked.length===2&&names.every(n=>linked.some(p=>p.name===n&&p.decision==='allow'&&uuid(p.id))),'Existing Access policies differ from expected two allow policies; no creation');
 // Existing configuration is read only; never modify its application or policy objects.
 return old[0];
}
const emailOK=s=>typeof s==='string'&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
async function resolveSingleOwner(){
 // Optional explicit owner through a GitHub secret (never through a workflow input or repository file).
 const explicit=(process.env.PP21_SUPERADMIN_EMAIL||'').trim().toLowerCase();
 if(explicit){ensure(emailOK(explicit),'Invalid explicitly configured single owner');return explicit}
 // The user's PrintPilot role does not establish a Cloudflare identity. Never infer it.
 console.log('No explicit PrintPilot Superadmin email configured. No administrator will be created.');
 return null;
}
function wrangler(...args){
 const r=spawnSync('npx',['--no-install','wrangler',...args],{stdio:'inherit',env:process.env});
 ensure(!r.error&&r.status===0,'Wrangler step failed; no further changes');
}
function config(id,enabled=false){
 ensure(uuid(id),'Invalid new D1 ID');
 return {name:W,main:'src/test-worker-21.js',compatibility_date:'2026-11-08',workers_dev:enabled,preview_urls:false,vars:{PRINTPILOT_TEST_ENV:MARK},d1_databases:[{binding:'DB',database_name:D,database_id:id,migrations_dir:'migrations'}]};
}
async function smoke(){
 for(let retry=0;retry<6;retry++){
  let ok=true;
  for(const path of ['/','/preview-21','/materials','/purchases','/messenger','/settings','/api/v2/test/modules','/api/v2/jobs','/api/v2/materials','/api/v2/purchases','/api/v2/messenger','/periodicals','/api/v2/periodicals','/personnel','/api/v2/personnel','/adressmanager/','/api/v2/adressmanager/access','/toolsammlung/','/toolsammlung/download/qr','/toolsammlung/install/qr']){
   const res=await fetch('https://'+HOST+path,{redirect:'manual',headers:{'CF-Access-Authenticated-User-Email':'spoof@example.test','CF-Access-Jwt-Assertion':'invalid-test-token'}});
   if(![302,303,307,308,401,403].includes(res.status)){ok=false;break}
   if([302,303,307,308].includes(res.status)){
    const loc=res.headers.get('location');if(!loc){ok=false;break}
    const dest=new URL(loc,'https://'+HOST);if(dest.protocol!=='https:'||!dest.hostname.endsWith('.cloudflareaccess.com')){ok=false;break}
   }
  }
  if(ok){console.log('Anonymous and forged-identity requests refused on every protected page/API.');return}
  await new Promise(r=>setTimeout(r,5000));
 }
 throw Error('Public endpoint failed anonymous protection smoke test');
}
function ownerOnly(policies,owner){
 return Array.isArray(policies)&&policies.length===1&&policies[0].decision==='allow'&&Array.isArray(policies[0].include)&&policies[0].include.length===1&&policies[0].include[0]?.email?.email?.toLowerCase()===owner&&(!policies[0].exclude||policies[0].exclude.length===0);
}
async function query(id,sql,params=[]){
 ensure(uuid(id),'Invalid database ID');
 const q=(await api('/d1/database/'+id+'/query',{method:'POST',body:{sql,params}})).result;
 ensure(Array.isArray(q)&&q[0]?.success!==false,'D1 query failed');return q[0]?.results||[];
}
async function insertOwner(id,owner){
 const check=await query(id,'SELECT marker,(SELECT count(*) FROM users) AS users FROM printpilot_test_environment WHERE id=1');
 ensure(check[0]?.marker===MARK&&check[0].users===0,'Refuse user assignment on nonempty/unverified test D1');
 await query(id,"INSERT INTO users(email,role,initials,active) VALUES(?, 'admin', 'AW', 1)",[owner]);
 await query(id,'INSERT INTO test_superadmins(email) VALUES(?)',[owner]);
 const confirmed=await query(id,"SELECT count(*) n FROM users u JOIN test_superadmins s ON s.email=u.email WHERE u.email=? AND role='admin' AND initials='AW' AND active=1",[owner]);
 ensure(confirmed[0]?.n===1,'Could not verify single admin');console.log('Exactly one confirmed SUPERADMIN assigned (AW); no other users added.');
}
async function main(){
 const [dbs,workers,baseline,owner]=await Promise.all([list('/d1/database'),list('/workers/workers'),accessBaseline(),resolveSingleOwner()]);
 const pinnedD=process.env.PP21_PINNED_D1||'',pinnedW=process.env.PP21_PINNED_WORKER||'';
 if(pinnedD||pinnedW){
  ensure(uuid(pinnedD)&&workerId(pinnedW)&&owner,'Activation requires both exact IDs and the explicitly confirmed owner secret');
  const db=dbs.find(d=>d.name===D&&d.uuid===pinnedD),w=workers.find(w=>w.name===W&&w.id===pinnedW);
  ensure(db&&w&&w.subdomain?.enabled===false&&w.subdomain?.previews_enabled===false,'Pinned resources absent or not dark; refuse activation');
  const details=(await api('/d1/database/'+pinnedD)).result;
  ensure(details.uuid===pinnedD&&details.name===D&&details.jurisdiction==='eu','Pinned database not confirmed');
  const check=await query(pinnedD,'SELECT marker,(SELECT count(*) FROM users) AS users,(SELECT count(*) FROM test_superadmins) AS admins,(SELECT revision FROM test_module_config WHERE id=1) AS revision FROM printpilot_test_environment WHERE id=1');
  ensure(check[0]?.marker===MARK&&check[0].users===0&&check[0].admins===0&&check[0].revision===1,'Pinned empty roster/configuration not confirmed');
  // Check deployed binding, not just resource names.
  const bindings=(await api('/workers/scripts/'+W+'/settings')).result?.bindings;
  ensure(Array.isArray(bindings)&&bindings.some(b=>b.name==='DB'&&b.type==='d1'&&b.id===pinnedD)&&bindings.some(b=>b.name==='PRINTPILOT_TEST_ENV'&&b.text===MARK),'Pinned Worker binding/marker not confirmed');
  return activate(pinnedD,w,baseline,owner);
 }
 ensure(!dbs.some(d=>d.name===D),'New database name already exists: refuse reuse or migrations');
 ensure(!workers.some(w=>w.name===W),'New Worker name already exists: refuse overwrite');
 console.log('Read-only checks passed: exact new names absent; old Access state confirmed without modification.');
 const made=(await api('/d1/database',{method:'POST',body:{name:D,jurisdiction:'eu'}})).result;
 ensure(made?.name===D&&uuid(made.uuid)&&made.jurisdiction==='eu','New EU database not verified, stop');
 const id=made.uuid;
 const verified=(await api('/d1/database/'+id)).result;
 ensure(verified?.name===D&&verified.uuid===id&&verified.jurisdiction==='eu'&&Number(verified.num_tables)===0,'New database identity/emptiness not verified, stop');
 ensure(!dbs.some(d=>d.uuid===id),'Returned database ID already existed, stop');
 console.log('Created isolated EU D1 '+D+' (database ID '+id+'); no existing databases changed.');
 // Fixed generated config, only the newly returned database ID is used.
 fs.writeFileSync('wrangler-v21-test.generated.json',JSON.stringify(config(id),null,2),{flag:'wx'});
 wrangler('d1','migrations','apply',D,'--remote','--config','wrangler-v21-test.generated.json');
 wrangler('d1','execute',D,'--remote','--config','wrangler-v21-test.generated.json','--file','scripts/v21-test-seed.sql');
 wrangler('d1','execute',D,'--remote','--config','wrangler-v21-test.generated.json','--file','scripts/v21-test-user-modules.sql');
 wrangler('d1','execute',D,'--remote','--config','wrangler-v21-test.generated.json','--file','scripts/v21-test-periodicals.sql');
 wrangler('d1','execute',D,'--remote','--config','wrangler-v21-test.generated.json','--file','scripts/v21-test-personnel.sql');
 wrangler('d1','execute',D,'--remote','--config','wrangler-v21-test.generated.json','--file','scripts/v21-test-comment-reads.sql');
 wrangler('d1','execute',D,'--remote','--config','wrangler-v21-test.generated.json','--file','scripts/v21-test-machine-planning.sql');
 wrangler('d1','execute',D,'--remote','--config','wrangler-v21-test.generated.json','--file','scripts/v21-test-tools.sql');
 const q=(await api('/d1/database/'+id+'/query',{method:'POST',body:{sql:"SELECT (SELECT marker FROM printpilot_test_environment WHERE id=1) AS marker,(SELECT count(*) FROM jobs) AS jobs,(SELECT count(*) FROM materials) AS materials,(SELECT count(*) FROM users) AS users,(SELECT count(*) FROM messenger_messages) AS messages,(SELECT count(*) FROM purchase_offers) AS offers"}})).result;
 const row=q?.[0]?.results?.[0];
 ensure(row?.marker===MARK&&row.jobs===3&&row.materials===3&&row.users===0&&row.messages===0&&row.offers===3,'Seed/empty-user verification failed');
 console.log('Migrations and fictional seed confirmed: 3 jobs, 3 materials, 3 offers, no users or messages.');
 // Deploy DARK: no workers.dev, no preview URLs, no route.
 wrangler('deploy','--config','wrangler-v21-test.generated.json');
 const matched=(await list('/workers/workers')).filter(w=>w.name===W);
 ensure(matched.length===1&&workerId(matched[0].id)&&!workers.some(w=>w.id===matched[0].id),'New Worker ID not verified');
 const w=matched[0];
 ensure(w.subdomain?.enabled===false&&w.subdomain?.previews_enabled===false,'Worker host or version URLs not verified disabled');
 console.log('Created isolated Worker with both URL types disabled. Worker ID '+w.id);
 if(!owner){console.log('WAITING_FOR_OWNER: verified new D1 and Worker remain dark. Set the single-owner secret and run this workflow manually with both printed resource IDs.');return}
 return activate(id,w,baseline,owner);
}
async function activate(id,w,baseline,owner){
 const target={type:'self_hosted',name:NEW_APP,destinations:[{type:'worker',worker_id:w.id}],policies:[{name:'PrintPilot 2.1 – only confirmed owner',decision:'allow',precedence:1,include:[{email:{email:owner}}]}],session_duration:'8h',app_launcher_visible:false};
 if(Array.isArray(baseline.allowed_idps))target.allowed_idps=baseline.allowed_idps;
 if(typeof baseline.auto_redirect_to_identity==='boolean')target.auto_redirect_to_identity=baseline.auto_redirect_to_identity;
 const created=(await api('/access/apps',{credential:access,method:'POST',body:target})).result;
 ensure(created?.name===NEW_APP&&uuid(created.id)&&created.id!==baseline.id,'New Access app identity not verified');
 const app=(await api('/access/apps/'+created.id,{credential:access})).result;
 ensure(app.name===NEW_APP&&Array.isArray(app.destinations)&&app.destinations.length===1&&app.destinations[0].type==='worker'&&app.destinations[0].worker_id===w.id,'Access destination does not match exactly the new Worker');
 const policies=await list('/access/apps/'+created.id+'/policies',access);
 ensure(ownerOnly(policies,owner),'New Access single-owner policy not verified');
 console.log('New Worker Access app verified; exactly one confirmed owner email allowed. No old policy modified.');
 // SUPERADMIN is an extra verified grant, distinct from the existing ADMIN role.
 await insertOwner(id,owner);
 // Only enable this new route after Access verification; preview remains off.
 await api('/workers/scripts/'+W+'/subdomain',{method:'POST',body:{enabled:true,previews_enabled:false}});
 try{
  const cur=(await api('/workers/workers/'+w.id)).result;ensure(cur.name===W&&cur.subdomain?.enabled===true&&cur.subdomain?.previews_enabled===false,'Route configuration could not be verified');
  await smoke();
 }catch(e){
  await api('/workers/scripts/'+W+'/subdomain',{method:'POST',body:{enabled:false,previews_enabled:false}});
  throw Error('Test URL disabled after failed verification: '+e.message);
 }
 console.log('Protected test URL: https://'+HOST+'/ ; one confirmed SUPERADMIN, no other test users.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});

