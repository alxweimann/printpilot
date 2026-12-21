import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker,{TEST_HOST,TEST_MARKER} from '../src/test-worker-21.js';
const api='/api/v2/test/modules';
function setup(){
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
 const dir=new URL('../migrations/',import.meta.url);
 for(const file of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(file,dir),'utf8'));
 sql.exec(readFileSync(new URL('../scripts/v21-test-seed.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../scripts/v21-test-user-modules.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../scripts/v21-test-periodicals.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../scripts/v21-test-personnel.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../scripts/v21-test-comment-reads.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../scripts/v21-test-machine-planning.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../scripts/v21-test-tools.sql',import.meta.url),'utf8'));
 for(const [role,id] of [['admin','owner'],['admin','admin'],['user','user'],['display','display']])sql.prepare('INSERT INTO users(email,role,initials) VALUES(?,?,?)').run(id+'@example.test',role,id.slice(0,2).toUpperCase()+id.slice(-1).toUpperCase());
 sql.exec("INSERT INTO test_superadmins(email) VALUES('owner@example.test')");
 const db={prepare(source){let args=[];const stmt=sql.prepare(source);return {bind(...values){args=values;return this},async first(){return stmt.get(...args)||null},async all(){return {results:stmt.all(...args)}},async run(){return {meta:{changes:Number(stmt.run(...args).changes)}}}}},async batch(stmts){sql.exec('BEGIN');try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}}};
 const call=(path='/',method='GET',data,role='owner',opts={})=>worker.fetch(new Request('https://'+(opts.host??TEST_HOST)+path,{method,headers:{'CF-Access-Authenticated-User-Email':'owner@example.test',...(method==='GET'?{}:{'content-type':opts.binary?'application/octet-stream':'application/json',...(opts.noHeader?{}:{'X-Requested-With':'PrintPilotMini'})})},body:data===undefined?undefined:opts.binary?data:JSON.stringify(data)}),{DB:db,PDF_STUDIO_ASSETS:opts.pdfAssets,PRINTPILOT_TEST_ENV:opts.marker??TEST_MARKER,...(opts.assets?{ADRESSMANAGER_ASSETS:opts.assets}:{})},role?{access:{getIdentity:async()=>({email:role+'@example.test'})}}:{});
 return {sql,call};
}
async function config(s){const r=await s.call(api);assert.equal(r.status,200);return r.json();}
async function update(s,changes){const c=await config(s);return s.call(api,'PUT',{revision:c.revision,modules:{...c.modules,...changes}});}
test('test worker fails closed for wrong host, marker, anonymous, forged header, unknown or inactive users',async()=>{
 const s=setup();try{
 assert.equal((await s.call('/', 'GET',undefined,'owner',{host:'prod.example.test'})).status,404);
 assert.equal((await s.call('/', 'GET',undefined,'owner',{marker:'wrong'})).status,503);
 assert.equal((await s.call('/', 'GET',undefined,null)).status,403);
 assert.equal((await s.call('/', 'GET',undefined,'unknown')).status,403);
 s.sql.exec("UPDATE users SET active=0 WHERE email='owner@example.test'");
 assert.equal((await s.call('/settings')).status,403);
 }finally{s.sql.close()}
});
test('only explicit superadmin can view and update module administration, never regular admin/user/display',async()=>{
 const s=setup();try{
 const config0=await config(s),page=await s.call('/settings');assert.equal(page.status,200);assert.match(await page.text(),/SUPERADMIN · 2.1 TEST/);
 for(const role of ['admin','user','display']){
  assert.equal((await s.call('/settings','GET',undefined,role)).status,403);
  assert.equal((await s.call(api,'GET',undefined,role)).status,403);
  assert.equal((await s.call(api,'PUT',config0,role)).status,403);
  assert.doesNotMatch(await (await s.call('/preview-21','GET',undefined,role)).text(),/Modulverwaltung · SUPERADMIN/);
 }
 assert.equal((await s.call(api,'PUT',config0,'owner',{noHeader:true})).status,415);
 assert.equal((await s.call(api,'PUT',{revision:1,modules:{...config0.modules,extra:true}})).status,422);
 const r=await s.call('/');assert.equal(r.status,200);assert.match(r.headers.get('x-robots-tag'),/noindex/);const h=await r.text();assert.match(h,/dark-timeline/);assert.match(h,/Modulverwaltung · SUPERADMIN/);
 }finally{s.sql.close()}
});
test('disabling modules blocks UI, API reads and writes; reenable restores untouched data',async()=>{
 const s=setup();try{
 const c=await config(s);assert.deepEqual(c.modules,{production:true,comments:true,materials:true,purchases:true,messenger:false,periodicals:false,personnel:false,adressmanager:false,toolsammlung:false,pdfstudio:true});
 assert.equal((await update(s,{production:false,comments:false,materials:false,purchases:false,pdfstudio:false})).status,200);
 for(const path of ['/preview-21','/classic','/materials','/purchases','/api/v2/jobs','/api/v2/jobs/TEST-001/comments','/api/v2/machines','/api/v2/finishing','/api/v2/materials','/api/v2/purchases','/api/v2/audit']){
  for(const role of ['owner','user','display'])assert.equal((await s.call(path,'GET',undefined,role)).status,403,path);
 }
 for(const path of ['/api/v2/jobs/TEST-001/comments','/api/v2/materials','/api/v2/purchases/orders'])assert.equal((await s.call(path,'POST',{message:'Kein Eintrag'})).status,403);
 assert.match(await (await s.call('/')).text(),/Keine Module freigeschaltet/);
 assert.equal((await s.call('/settings')).status,200);
 assert.equal(s.sql.prepare('SELECT count(*) n FROM jobs').get().n,3);
 assert.equal(s.sql.prepare('SELECT count(*) n FROM job_comments').get().n,1);
 assert.equal(s.sql.prepare('SELECT count(*) n FROM materials').get().n,3);
 assert.equal(s.sql.prepare('SELECT count(*) n FROM purchase_offers').get().n,3);
 assert.equal((await update(s,{production:true,comments:true,materials:true,purchases:true})).status,200);
 assert.equal((await s.call('/api/v2/jobs')).status,200);
 assert.equal((await (await s.call('/api/v2/jobs/TEST-001/comments')).json()).comments.length,1);
 assert.equal((await s.call('/api/v2/materials')).status,200);
 assert.equal((await s.call('/api/v2/purchases')).status,200);
 assert.equal(s.sql.prepare("SELECT count(*) n FROM audit_log WHERE action='module-config-update'").get().n,2);
 }finally{s.sql.close()}
});
test('dependencies, revision conflicts, navigation and messenger safety gate',async()=>{
 const s=setup();try{
 const start=await config(s);
 assert.equal((await update(s,{production:false})).status,422);
 assert.equal((await update(s,{materials:false})).status,422);
 assert.equal((await update(s,{comments:false,purchases:false})).status,200);
 assert.equal((await s.call(api,'PUT',start)).status,409);
 const h=await (await s.call('/preview-21')).text();assert.doesNotMatch(h,/body\.append\(commentsPanel\(j\)\)/);assert.doesNotMatch(h,/href="\/purchases"/);
 assert.equal((await s.call('/api/v2/jobs/TEST-001/comments')).status,403);
 assert.equal((await s.call('/api/v2/jobs')).status,200);
 assert.equal((await s.call('/messenger')).status,403);
 assert.equal((await update(s,{messenger:true})).status,200);
 assert.equal((await s.call('/messenger')).status,200);
 assert.equal((await s.call('/api/v2/messenger')).status,503);
 assert.equal((await s.call('/api/v2/messenger/rooms','POST',{})).status,503);
 assert.equal((await s.call('/messenger','GET',undefined,'display')).status,403);
 }finally{s.sql.close()}
});
const usersApi='/api/v2/test/user-modules';
async function getUsers(s){const r=await s.call(usersApi);assert.equal(r.status,200);return r.json();}
async function grant(s,id,changes){const old=(await getUsers(s)).users.find(u=>u.email===id+'@example.test');return s.call(usersApi,'PUT',{email:old.email,revision:old.revision,modules:{...old.modules,...changes}});}
test('individual grants default to none, owner inherits global modules and users cannot change grants',async()=>{
 const s=setup();try{
  const roster=await getUsers(s);
  assert.equal(roster.users.length,4);
  const owner=roster.users.find(u=>u.superadmin);assert.equal(owner.role,'SUPERADMIN');assert.equal(owner.effective.production,true);
  for(const id of ['admin','user','display']){
   const u=roster.users.find(x=>x.email===id+'@example.test');
   assert.equal(u.revision,0);assert.ok(Object.values(u.modules).every(v=>v===false));
   assert.equal((await s.call('/','GET',undefined,id)).status,200);
   assert.match(await (await s.call('/','GET',undefined,id)).text(),/Keine Module freigeschaltet/);
   for(const path of ['/preview-21','/api/v2/jobs','/materials','/api/v2/materials','/purchases','/api/v2/purchases','/api/v2/jobs/TEST-001/comments','/settings/users',usersApi])assert.equal((await s.call(path,'GET',undefined,id)).status,403,path);
   assert.equal((await s.call(usersApi,'PUT',{email:u.email,revision:0,modules:{...u.modules,production:true}},id)).status,403);
  }
  assert.equal((await s.call('/settings/users')).status,200);
  assert.match(await (await s.call('/settings/users')).text(),/Benutzerrechte/);
  assert.equal((await grant(s,'owner',{production:false,comments:false})).status,403);
  assert.equal((await s.call(usersApi,'PUT',{email:'unknown@example.test',revision:0,modules:{production:true,comments:false,materials:false,purchases:false,messenger:false,periodicals:false,personnel:false,adressmanager:false,toolsammlung:false,pdfstudio:false}})).status,404);
  assert.equal((await s.call('/api/v2/jobs','GET',undefined,'owner')).status,200);
 }finally{s.sql.close()}
});
test('grant specific modules per user, enforce roles and direct API writes, update effective navigation',async()=>{
 const s=setup();try{
  assert.equal((await grant(s,'user',{production:true,comments:true})).status,200);
  assert.equal((await grant(s,'display',{materials:true})).status,200);
  assert.equal((await grant(s,'admin',{materials:true,purchases:true})).status,200);
  const prod=await s.call('/','GET',undefined,'user');assert.equal(prod.status,200);const h=await prod.text();
  assert.match(h,/dark-timeline/);assert.doesNotMatch(h,/href="\/materials"|href="\/purchases"|Modulverwaltung · SUPERADMIN/);
  assert.equal((await s.call('/api/v2/jobs','GET',undefined,'user')).status,200);
  assert.equal((await s.call('/api/v2/jobs/TEST-001/comments','POST',{message:'Fiktiver Nutzerkommentar'},'user')).status,201);
  assert.equal((await s.call('/api/v2/materials','GET',undefined,'user')).status,403);
  assert.equal((await s.call('/api/v2/materials','POST',{},'user')).status,403);
  const display=await s.call('/','GET',undefined,'display');const dh=await display.text();assert.match(dh,/href="\/materials"/);assert.doesNotMatch(dh,/href="\/preview-21"|href="\/purchases"/);
  assert.equal((await s.call('/api/v2/materials','GET',undefined,'display')).status,200);
  assert.equal((await s.call('/api/v2/materials','POST',{},'display')).status,403);
  assert.equal((await s.call('/api/v2/purchases','GET',undefined,'admin')).status,200);
  assert.equal((await s.call('/api/v2/jobs','GET',undefined,'admin')).status,403);
  assert.equal((await s.call('/api/v2/jobs/TEST-001/comments','POST',{message:'Nicht freigegeben'},'admin')).status,403);
  assert.equal((await s.call('/api/v2/audit','GET',undefined,'admin')).status,403);
  assert.equal((await grant(s,'user',{comments:false})).status,200);
  assert.equal((await s.call('/api/v2/jobs/TEST-001/comments','GET',undefined,'user')).status,403);
  assert.equal((await s.call('/api/v2/jobs','GET',undefined,'user')).status,200);
  assert.doesNotMatch(await (await s.call('/preview-21','GET',undefined,'user')).text(),/body\.append\(commentsPanel\(j\)\)/);
  assert.equal(s.sql.prepare("SELECT count(*) n FROM job_comments WHERE message='Fiktiver Nutzerkommentar'").get().n,1);
 }finally{s.sql.close()}
});
test('global switches override individual grants without losing them, dependencies and role restrictions enforced',async()=>{
 const s=setup();try{
  assert.equal((await grant(s,'user',{comments:true})).status,422);
  assert.equal((await grant(s,'user',{purchases:true})).status,422);
  assert.equal((await grant(s,'display',{messenger:true})).status,422);
  assert.equal((await grant(s,'user',{materials:true,purchases:true,messenger:true})).status,200);
  assert.equal((await s.call('/api/v2/purchases','GET',undefined,'user')).status,200);
  assert.equal((await update(s,{materials:false,purchases:false})).status,200);
  assert.equal((await s.call('/api/v2/materials','GET',undefined,'user')).status,403);
  assert.equal((await s.call('/api/v2/purchases','GET',undefined,'user')).status,403);
  let u=(await getUsers(s)).users.find(u=>u.role==='USER');
  assert.equal(u.modules.materials,true);assert.equal(u.effective.materials,false);
  assert.equal((await update(s,{materials:true,purchases:true,messenger:true})).status,200);
  assert.equal((await s.call('/api/v2/purchases','GET',undefined,'user')).status,200);
  assert.equal((await s.call('/messenger','GET',undefined,'user')).status,200);
  assert.equal((await s.call('/api/v2/messenger','GET',undefined,'user')).status,503);
  assert.equal((await grant(s,'user',{materials:false,purchases:false})).status,200);
  assert.equal((await s.call('/api/v2/materials','GET',undefined,'user')).status,403);
  assert.equal((await s.call('/api/v2/purchases','GET',undefined,'user')).status,403);
 }finally{s.sql.close()}
});
test('grant revision concurrency, protection headers, inactivity, auditing and role changes',async()=>{
 const s=setup();try{
  const base=(await getUsers(s)).users.find(u=>u.role==='USER');
  const data={email:base.email,revision:base.revision,modules:{...base.modules,materials:true}};
  assert.equal((await s.call(usersApi,'PUT',data,'owner',{noHeader:true})).status,415);
  assert.equal((await s.call(usersApi,'PUT',{...data,extra:true})).status,422);
  assert.equal((await s.call(usersApi,'PUT',data)).status,200);
  assert.equal((await s.call(usersApi,'PUT',data)).status,409);
  assert.equal((await grant(s,'user',{production:true,comments:true,messenger:true})).status,200);
  assert.equal(s.sql.prepare("SELECT count(*) n FROM audit_log WHERE entity_type='user-module-grant'").get().n,2);
  assert.equal((await grant(s,'admin',{production:true,comments:true,materials:true,purchases:true})).status,200);
  const events=await (await s.call('/api/v2/audit','GET',undefined,'admin')).json();
  assert.ok(events.events.every(e=>!['module-config','user-module-grant'].includes(e.entity_type)));
  s.sql.exec("UPDATE users SET role='display' WHERE email='user@example.test'");
  assert.equal((await update(s,{messenger:true})).status,200);
  assert.equal((await s.call('/messenger','GET',undefined,'user')).status,403);
  assert.equal((await s.call('/api/v2/jobs/TEST-001/comments','POST',{message:'read only'},'user')).status,403);
  s.sql.exec("UPDATE users SET active=0 WHERE email='user@example.test'");
  assert.equal((await s.call('/','GET',undefined,'user')).status,403);
  assert.equal((await grant(s,'user',{materials:false})).status,409);
 }finally{s.sql.close()}
});
const accountsApi='/api/v2/test/accounts';
async function accounts(s){const r=await s.call(accountsApi);assert.equal(r.status,200);return r.json();}
const make=(email='new@example.test',initials='NW',role='USER')=>({email,initials,role});
async function changeAccount(s,id,patch){const u=(await accounts(s)).users.find(u=>u.email===id+'@example.test');return s.call(accountsApi,'PUT',{email:u.email,initials:u.initials,role:u.role,active:u.active,revision:u.revision,...patch});}
test('only SUPERADMIN can read, create or change accounts; own account cannot be changed',async()=>{
 const s=setup();try{
  const owner=(await accounts(s)).users.find(u=>u.superadmin);assert.equal(owner.role,'SUPERADMIN');
  for(const id of ['admin','user','display']){
   assert.equal((await s.call('/settings/accounts','GET',undefined,id)).status,403);
   assert.equal((await s.call(accountsApi,'GET',undefined,id)).status,403);
   assert.equal((await s.call(accountsApi,'POST',make(),id)).status,403);
   assert.equal((await s.call(accountsApi,'PUT',{email:owner.email,initials:'OW',role:'USER',active:false,revision:owner.revision},id)).status,403);
  }
  assert.equal((await changeAccount(s,'owner',{role:'USER',active:false})).status,403);
  assert.equal((await s.call(accountsApi,'DELETE',{})).status,405);
  const page=await s.call('/settings/accounts');assert.equal(page.status,200);assert.match(await page.text(),/Cloudflare-Zugang bleibt separat/);
  assert.match(await (await s.call('/settings')).text(),/href="\/settings\/accounts"/);
 }finally{s.sql.close()}
});
test('new account starts inactive and without grants; validates emails, initials and roles',async()=>{
 const s=setup();try{
  assert.equal((await s.call(accountsApi,'POST',make(),'owner',{noHeader:true})).status,415);
  for(const entry of [make('invalid'),make('new@example.test','A'),make('new@example.test','NW','SUPERADMIN'),{...make(),active:true},make('new@example.test','TOOLONG'),make('new@example.test','<JS>')])assert.equal((await s.call(accountsApi,'POST',entry)).status,422);
  assert.equal((await s.call(accountsApi,'POST',make('admin@example.test'))).status,409);
  assert.equal((await s.call(accountsApi,'POST',make('new@example.test','ADN'))).status,409);
  const result=await s.call(accountsApi,'POST',make(' NEW@example.test ',' nw '));assert.equal(result.status,201);
  const d=await result.json(),u=d.users.find(u=>u.email==='new@example.test');assert.equal(u.active,false);assert.equal(u.role,'USER');assert.equal(u.initials,'NW');
  assert.equal(d.history[0].action,'account-create');assert.equal(d.history[0].before,null);
  assert.equal((await s.call('/','GET',undefined,'new')).status,403);
  assert.ok(Object.values((await getUsers(s)).users.find(x=>x.email===u.email).modules).every(x=>x===false));
  assert.equal(s.sql.prepare("SELECT count(*) n FROM test_superadmins").get().n,1);
 }finally{s.sql.close()}
});
test('account activation, module grants, protected role rights, deactivation and reactivation',async()=>{
 const s=setup();try{
  assert.equal((await s.call(accountsApi,'POST',make())).status,201);
  assert.equal((await changeAccount(s,'new',{active:true})).status,200);
  assert.equal((await s.call('/','GET',undefined,'new')).status,200);
  assert.equal((await s.call('/api/v2/jobs','GET',undefined,'new')).status,403);
  assert.equal((await grant(s,'new',{production:true,comments:true,messenger:true})).status,200);
  assert.equal((await s.call('/api/v2/jobs','GET',undefined,'new')).status,200);
  assert.equal((await changeAccount(s,'new',{role:'DISPLAY',initials:'NEW'})).status,200);
  const updated=(await getUsers(s)).users.find(x=>x.email==='new@example.test');assert.equal(updated.role,'DISPLAY');assert.equal(updated.modules.messenger,false);
  assert.equal(s.sql.prepare("SELECT count(*) n FROM audit_log WHERE action='user-module-role-revoke'").get().n,1);
  assert.equal((await s.call('/api/v2/jobs/TEST-001/comments','POST',{message:'No'},'new')).status,403);
  assert.equal((await changeAccount(s,'new',{active:false})).status,200);
  assert.equal((await s.call('/','GET',undefined,'new')).status,403);
  assert.equal((await s.call('/api/v2/jobs','GET',undefined,'new')).status,403);
  assert.equal((await changeAccount(s,'new',{active:true,role:'USER'})).status,200);
  assert.equal((await s.call('/api/v2/jobs','GET',undefined,'new')).status,200);
  assert.equal((await getUsers(s)).users.find(x=>x.email==='new@example.test').modules.messenger,false);
  assert.equal((await accounts(s)).history.filter(x=>x.email==='new@example.test').length,5);
 }finally{s.sql.close()}
});
test('account revisions prevent stale writes and account audit is private',async()=>{
 const s=setup();try{
  const u=(await accounts(s)).users.find(x=>x.email==='user@example.test'),base={email:u.email,initials:u.initials,role:u.role,active:u.active,revision:u.revision};
  assert.equal((await s.call(accountsApi,'PUT',{...base,initials:'USR2'})).status,200);
  assert.equal((await s.call(accountsApi,'PUT',{...base,active:false})).status,409);
  assert.equal((await changeAccount(s,'user',{initials:'ADN'})).status,409);
  assert.equal((await changeAccount(s,'user',{role:'SUPERADMIN'})).status,422);
  assert.equal((await s.call(accountsApi,'PUT',{...base,email:'unknown@example.test'})).status,404);
  assert.equal((await grant(s,'admin',{production:true,comments:true,materials:true,purchases:true})).status,200);
  const events=await (await s.call('/api/v2/audit','GET',undefined,'admin')).json();assert.ok(events.events.every(e=>e.entity_type!=='test-account'&&e.entity_type!=='user-module-grant'));
  const d=await accounts(s);assert.equal(d.history.length,1);assert.equal(d.history[0].after.initials,'USR2');
 }finally{s.sql.close()}
});


test('Periodika: global and per-user permission gates, fixed dates, issue exceptions and safe writes',async()=>{
 const s=setup();try{
  const path='/api/v2/periodicals',range=path+'/timeline?from=2026-12-21&to=2027-01-10';
  assert.equal((await s.call(path)).status,403);
  assert.equal((await update(s,{periodicals:true})).status,200);
  assert.equal((await s.call(path,'GET',undefined,'user')).status,403);
  const input={name:'Wochenblatt',customer:'Verlag',notes:'',anchorMonday:'2026-12-21',intervalWeeks:1,delivery:{weekday:1,weekOffset:0,time:'10:00'},proof:{weekday:3,weekOffset:0,time:'12:00'},completion:{weekday:5,weekOffset:0,time:'15:00'},holidays:['2026-12-25']};
  assert.equal((await s.call(path,'POST',input,'owner',{noHeader:true})).status,415);
  const created=await s.call(path,'POST',input);assert.equal(created.status,201);const {series:initial}=await created.json();
  const timeline=async()=>{const r=await s.call(range);assert.equal(r.status,200);return (await r.json()).issues};
  let rows=await timeline();assert.equal(rows.length,3);assert.equal(rows[0].milestones[2].holiday,true);
  assert.ok(rows.every(i=>i.milestones.every(m=>m.blocksCapacity===false)));
  const action=(revision,action,extra,role='owner')=>s.call(path,'PUT',{id:initial.id,revision,action,...extra},role);
  assert.equal((await grant(s,'display',{periodicals:true})).status,200);
  assert.equal((await grant(s,'user',{periodicals:true})).status,200);
  assert.equal((await s.call(path,'POST',input,'display')).status,403);
  assert.equal((await s.call(path,'POST',input,'user')).status,403);
  assert.equal((await s.call(range,'GET',undefined,'display')).status,200);
  assert.equal((await action(1,'pause',{paused:true},'user')).status,403);
  assert.equal((await action(1,'status',{anchor:'2026-12-21',kind:'delivery',done:true},'user')).status,200);
  assert.equal((await action(1,'pause',{paused:true})).status,409);
  rows=await timeline();assert.equal(rows[0].milestones[0].done,true);
  const milestones=rows[0].milestones.map(m=>({kind:m.kind,date:m.date,time:m.time}));milestones[2].date='2026-12-28';
  assert.equal((await action(2,'issue',{anchor:'2026-12-21',milestones})).status,200);
  assert.equal((await timeline())[0].milestones[2].date,'2026-12-28');
  assert.equal((await action(3,'skip',{anchor:'2026-12-28',skipped:true})).status,200);
  assert.equal((await timeline()).length,2);
  assert.equal((await action(4,'skip',{anchor:'2026-12-28',skipped:false})).status,200);
  assert.equal((await action(5,'pause',{paused:true})).status,200);
  assert.equal((await timeline()).length,0);
  assert.equal((await action(6,'pause',{paused:false})).status,200);
  assert.equal((await timeline()).length,3);
  assert.equal((await action(7,'end',{endBefore:'2027-01-04'})).status,200);
  assert.equal((await timeline()).length,2);
  assert.equal((await update(s,{periodicals:false,personnel:false,adressmanager:false,toolsammlung:false})).status,200);
  assert.equal((await s.call(range)).status,403);
  assert.equal((await update(s,{periodicals:true})).status,200);
  assert.equal((await timeline()).length,2);
 }finally{s.sql.close()}
});
test('Periodika future schedule changes, moved milestones, UI scripts and no alternative planning view',async()=>{
 const s=setup();try{
  await update(s,{periodicals:true});const path='/api/v2/periodicals';
  const data={name:'Monatsblatt',customer:'',notes:'',anchorMonday:'2026-12-21',intervalWeeks:1,delivery:{weekday:1,weekOffset:0,time:'10:00'},proof:{weekday:2,weekOffset:0,time:'10:00'},completion:{weekday:3,weekOffset:0,time:'10:00'},holidays:[]};
  const {series:a}=await (await s.call(path,'POST',data)).json();
  assert.equal((await s.call(path,'PUT',{...data,id:a.id,revision:1,action:'edit',scope:'future',anchorMonday:'2026-12-28',intervalWeeks:2,completion:{weekday:5,weekOffset:0,time:'11:00'}})).status,200);
  const rows=(await (await s.call(path+'/timeline?from=2026-12-21&to=2027-01-15')).json()).issues;
  assert.deepEqual(rows.map(i=>i.anchor),['2026-12-21','2026-12-28','2027-01-11']);
  assert.deepEqual(rows.map(i=>i.milestones[2].date),['2026-12-23','2027-01-01','2027-01-15']);
  for(const p of ['/periodicals','/preview-21']){
   const r=await s.call(p);assert.equal(r.status,200);const h=await r.text();
   for(const script of h.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(script[1]));
   if(p==='/preview-21'){assert.match(h,/showPeriodicals/);assert.match(h,/loadPeriodicalTimeline\(dates\)/);assert.doesNotMatch(h,/>Karten<\/button>/)}
  }
  assert.equal((await s.call('/classic')).status,404);
 }finally{s.sql.close()}
});

test('Personnel account balances, holiday/weekend exclusion, approvals, privacy and revision conflicts',async()=>{
 const s=setup();try{
  const path='/api/v2/personnel',timeline=path+'/timeline?from=2026-12-21&to=2026-12-31';
  assert.equal((await s.call(path)).status,403);
  assert.equal((await update(s,{personnel:true})).status,200);
  assert.equal((await s.call(path,'GET',undefined,'user')).status,403);
  assert.equal((await grant(s,'user',{personnel:true,production:true})).status,200);
  assert.equal((await grant(s,'display',{personnel:true,production:true})).status,200);
  assert.equal((await grant(s,'admin',{personnel:true})).status,200);
  const own='user@example.test',other='admin@example.test';
  const config={action:'account',email:own,revision:0,year:2026,entitlement:40,carryover:4,workdays:[1,2,3,4,5],holidays:['2026-12-25']};
  const action=(role,revision,action,extra={},email=own)=>s.call(path,'PUT',{email,revision,action,...extra},role);
  assert.equal((await s.call(path,'PUT',config,'owner',{noHeader:true})).status,415);
  assert.equal((await s.call(path,'PUT',config,'user')).status,403);
  assert.equal((await s.call(path,'PUT',config)).status,200);
  const read=async(role='owner')=>(await (await s.call(path,'GET',undefined,role)).json()).employees;
  assert.equal((await read('user')).length,1);assert.equal((await read('user'))[0].email,own);
  assert.equal((await s.call(path,'GET',undefined,'display')).status,403);
  assert.equal((await s.call('/personnel','GET',undefined,'display')).status,403);
  const vacation={type:'vacation',from:'2026-12-23',to:'2026-12-28',half:false,approve:false};
  assert.equal((await action('user',1,'request',vacation,other)).status,403);
  assert.equal((await action('user',1,'request',{...vacation,approve:true})).status,403);
  assert.equal((await action('user',1,'request',vacation)).status,200);
  let emp=(await read()).find(x=>x.email===own),r=emp.requests[0];
  assert.deepEqual(r.days,['2026-12-23','2026-12-24','2026-12-28']);
  assert.equal(r.units,6);assert.equal(emp.accounts[0].pending,6);assert.equal(emp.accounts[0].remaining,44);assert.equal(emp.accounts[0].available,38);
  assert.equal((await (await s.call(timeline,'GET',undefined,'display')).json()).entries.length,0);
  assert.equal((await action('user',2,'request',vacation)).status,422);
  assert.equal((await action('user',1,'cancel',{id:r.id})).status,409);
  assert.equal((await action('user',2,'decide',{id:r.id,status:'approved'})).status,403);
  assert.equal((await action('owner',2,'decide',{id:r.id,status:'approved'})).status,200);
  emp=(await read()).find(x=>x.email===own);assert.equal(emp.accounts[0].approved,6);assert.equal(emp.accounts[0].pending,0);assert.equal(emp.accounts[0].remaining,38);
  assert.equal((await action('user',3,'cancel',{id:r.id})).status,422);
  const entries=(await (await s.call(timeline,'GET',undefined,'display')).json()).entries;
  assert.equal(entries.length,3);assert.ok(entries.every(x=>x.type==='vacation'&&!('email'in x)&&!('id'in x)));
  assert.equal((await action('owner',3,'request',{type:'sick',from:'2026-12-29',to:'2026-12-29',half:true,approve:true})).status,200);
  const normal=(await (await s.call(timeline,'GET',undefined,'display')).json()).entries;
  assert.deepEqual(normal.at(-1),{date:'2026-12-29',initials:'USR',type:'absence',half:true});
  assert.equal((await (await s.call(timeline)).json()).entries.at(-1).type,'sick');
  assert.equal((await (await s.call(timeline,'GET',undefined,'user')).json()).entries.at(-1).type,'sick');
  assert.equal((await action('owner',4,'cancel',{id:r.id})).status,200);
  assert.equal((await read()).find(x=>x.email===own).accounts[0].remaining,44);
  assert.equal((await update(s,{personnel:false})).status,200);
  assert.equal((await s.call(path)).status,403);assert.equal((await s.call(timeline)).status,403);
  assert.equal((await update(s,{personnel:true})).status,200);
  assert.equal((await read()).find(x=>x.email===own).requests.length,2);
 }finally{s.sql.close()}
});
test('Personnel rejects overspending, weekends, overlapping requests, year boundaries and changed date basis; half days and rejection release balance',async()=>{
 const s=setup();try{
  const path='/api/v2/personnel';await update(s,{personnel:true});await grant(s,'user',{personnel:true});
  const email='user@example.test',a={action:'account',email,revision:0,year:2026,entitlement:2,carryover:0,workdays:[1,2,3,4,5],holidays:['2026-12-25']};
  assert.equal((await s.call(path,'PUT',a)).status,200);
  const post=(revision,fields,role='user')=>s.call(path,'PUT',{email,revision,action:'request',type:'vacation',from:'2026-12-21',to:'2026-12-21',half:true,approve:false,...fields},role);
  assert.equal((await post(1,{from:'2026-12-27',to:'2026-12-27'})).status,422);
  assert.equal((await post(1,{from:'2026-12-31',to:'2027-01-01',half:false})).status,422);
  assert.equal((await post(1,{to:'2026-12-22'})).status,422);
  assert.equal((await post(1,{})).status,200);
  assert.equal((await post(2,{from:'2026-12-22',to:'2026-12-22',half:false})).status,422);
  assert.equal((await post(2,{from:'2026-12-22',to:'2026-12-22'})).status,200);
  assert.equal((await s.call(path,'PUT',{...a,revision:3,entitlement:1})).status,422);
  assert.equal((await s.call(path,'PUT',{...a,revision:3,workdays:[1,2]})).status,422);
  const me=(await (await s.call(path,'GET',undefined,'user')).json()).employees[0];
  assert.equal(me.accounts[0].available,0);
  assert.equal((await s.call(path,'PUT',{email,revision:3,action:'decide',id:me.requests[0].id,status:'rejected'})).status,200);
  assert.equal((await post(4,{from:'2026-12-23',to:'2026-12-23'})).status,200);
  assert.equal((await post(5,{type:'sick'})).status,403);
 }finally{s.sql.close()}
});
test('Personnel timeline works independently and alongside periodicals, validates scripts and does not expose personal UI to display',async()=>{
 const s=setup();try{
  await update(s,{personnel:true});
  for(const periodicals of [false,true]){
   await update(s,{periodicals});const h=await (await s.call('/preview-21')).text();
   assert.match(h,/showPersonnel/);assert.match(h,/loadPersonnelTimeline\(dates\)/);assert.match(h,/dataset\.personnelDate=ymd\(date\)/);
   if(periodicals)assert.match(h,/loadPeriodicalTimeline\(dates\);loadPersonnelTimeline\(dates\)/);
   for(const script of h.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(script[1]));
  }
  const h=await (await s.call('/personnel')).text();for(const script of h.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(script[1]));
  await grant(s,'display',{personnel:true,production:true});
  const display=await (await s.call('/preview-21','GET',undefined,'display')).text();assert.match(display,/showPersonnel/);assert.doesNotMatch(display,/href="\/personnel"/);
  assert.equal((await s.call('/api/v2/personnel/timeline?from=2026-01-01&to=2026-12-31')).status,422);
 }finally{s.sql.close()}
});

test('Personnel forms use equal-width bottom-aligned controls and responsive account cells',async()=>{
 const s=setup();try{
  await update(s,{personnel:true});
  const html=await (await s.call('/personnel')).text();
  assert.match(html,/\.row\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\);gap:8px;align-items:end/);
  assert.match(html,/input:not\(\[type=checkbox\]\),select,button\{height:44px;min-height:44px/);
  assert.match(html,/\.row>\*\{min-width:0;width:100%;margin:0\}/);
  assert.match(html,/@media\(max-width:480px\)\{[^}]*\}\.stats\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(html,/@media\(max-width:350px\)\{\.row\{grid-template-columns:minmax\(0,1fr\)/);
 }finally{s.sql.close()}
});
test('2.1 order management and per-account unread receipts: exact IDs, own exclusion, rights, no unseen mark',async()=>{
 const s=setup();try{
 await grant(s,'user',{production:true,comments:true});
 await grant(s,'admin',{production:true,comments:true});
 await grant(s,'display',{production:true,comments:true});
 const job={id:'READS-1',customer:'Test',product:'Flyer',quantity:'600',date:'2026-12-22',status:'Freigegeben',steps:['Schneiden'],machine:'Xerox Iridesse',hint:'Hinweis',dueDate:'2026-12-23'};
 const created=await s.call('/api/v2/jobs','POST',job);assert.equal(created.status,201);
 const j=(await created.json()).job;
 assert.equal((await s.call('/api/v2/jobs','POST',{...job,id:'READS-2'},'user')).status,403);
 assert.equal((await s.call('/api/v2/jobs/READS-1','PUT',{...j,steps:['Falzen']},'owner')).status,409);
 assert.equal((await s.call('/api/v2/jobs/READS-1','PUT',{...j,customer:'Neu',steps:['Schneiden','Falzen']},'owner')).status,200);
 const post=async(role,message)=>{const r=await s.call('/api/v2/jobs/READS-1/comments','POST',{message},role);assert.equal(r.status,201);return (await r.json()).comment.id};
 const a=await post('owner','Erster Hinweis'),b=await post('user','Zweiter Hinweis');
 const count=async role=>{const r=await s.call('/api/v2/comment-unread','GET',undefined,role);assert.equal(r.status,200);return (await r.json()).unread.find(x=>x.job_id==='READS-1')?.count||0};
 assert.equal(await count('owner'),1);assert.equal(await count('user'),1);assert.equal(await count('admin'),2);
 const path='/api/v2/jobs/READS-1/comments/read';assert.equal((await s.call(path,'POST',{ids:[a,b]},'display')).status,403);
 assert.equal((await s.call(path,'POST',{ids:[a]},'user',{noHeader:true})).status,415);
 assert.equal((await s.call(path,'POST',{ids:[a]},'user')).status,200);assert.equal(await count('user'),0);assert.equal(await count('admin'),2);
 const c=await post('owner','Späterer Hinweis');assert.equal(await count('user'),1);
 assert.equal((await s.call(path,'POST',{ids:[a]},'user')).status,200);assert.equal(await count('user'),1);
 assert.equal((await s.call(path,'POST',{ids:[c]},'user')).status,200);assert.equal(await count('user'),0);
 assert.equal((await s.call('/api/v2/comment-unread','GET',undefined,'display')).status,403);
 const h=await (await s.call('/')).text();assert.match(h,/\+ Neuer Auftrag/);assert.match(h,/id="fullOrderEditor"/);assert.match(h,/id="orderList"/);assert.match(h,/order-unread-badge/);assert.match(h,/markOrderComments/);for(const script of h.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(script[1]));
 const u=await (await s.call('/','GET',undefined,'user')).text();assert.doesNotMatch(u,/id="fullOrderEditor"/);assert.match(u,/id="orderList"/);for(const script of u.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(script[1]));
 await update(s,{comments:false});assert.equal((await s.call('/api/v2/comment-unread')).status,403);assert.equal((await s.call(path,'POST',{ids:[c]},'owner')).status,403);assert.doesNotMatch(await (await s.call('/')).text(),/id="unreadOverview"/);
 }finally{s.sql.close()}
});
test('machine planning, job minute estimates and touch moves remain protected and revision checked',async()=>{
 const s=setup();try{
 await grant(s,'user',{production:true});await grant(s,'display',{production:true});
 const path='/api/v2/machine-planning',profile={category:'Druck',active:true,minutes:[480,480,480,480,360,0,0],blocked:[{from:'2026-12-24',to:'2026-12-25',reason:'Wartung'}]};
 const machines=await (await s.call(path)).json();const name=machines.machines[0].name;
 assert.equal((await s.call(path,'PUT',{name,revision:0,profile},'user')).status,403);
 assert.equal((await s.call(path,'PUT',{name,revision:0,profile},'owner',{noHeader:true})).status,415);
 assert.equal((await s.call(path,'PUT',{name,revision:0,profile:{...profile,minutes:[-1,0,0,0,0,0,0]}})).status,422);
 assert.equal((await s.call(path,'PUT',{name,revision:0,profile})).status,200);
 assert.equal((await s.call(path,'PUT',{name,revision:0,profile})).status,409);
 assert.deepEqual((await (await s.call(path,'GET',undefined,'display')).json()).machines.find(m=>m.name===name).profile,profile);
 const job={id:'TOUCH-1',customer:'Test',product:'Flyer',quantity:'600',date:'2026-12-21',dueDate:'2026-12-25',status:'Freigegeben',machine:name,steps:[],fixed:true,plannedMinutes:90};
 assert.equal((await s.call('/api/v2/jobs','POST',{...job,plannedMinutes:-1})).status,422);
 const r=await s.call('/api/v2/jobs','POST',job);assert.equal(r.status,201);const j=(await r.json()).job;assert.equal(j.plannedMinutes,90);
 const move='/api/v2/jobs/TOUCH-1/move',body={date:'2026-12-22',revision:j.revision,relativeId:null};
 assert.equal((await s.call(move,'POST',body,'user')).status,403);
 assert.equal((await s.call(move,'POST',body)).status,409);
 assert.equal((await s.call(move,'POST',{...body,confirmFixedMove:true})).status,200);
 assert.equal((await s.call(move,'POST',{...body,confirmFixedMove:true})).status,409);
 const moved=(await (await s.call('/api/v2/jobs')).json()).jobs.find(x=>x.id===job.id);assert.equal(moved.date,'2026-12-22');assert.equal(moved.dueDate,job.dueDate);assert.equal(moved.plannedMinutes,90);
 const h=await (await s.call('/')).text();assert.match(h,/id="timelineLock"/);assert.match(h,/touch-action:none/);assert.match(h,/pointercancel/);assert.match(h,/setPointerCapture/);assert.match(h,/id="machineManager"/);assert.match(h,/id="orderMinutes"/);assert.match(h,/paintCapacity\(\)/);for(const script of h.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(script[1]));
 const u=await (await s.call('/','GET',undefined,'user')).text();assert.doesNotMatch(u,/id="timelineLock"/);assert.match(u,/id="machineManager"/);
 const display=await (await s.call('/','GET',undefined,'display')).text();assert.doesNotMatch(display,/id="timelineLock"|id="machineManager"/);
 await update(s,{production:false,comments:false});assert.equal((await s.call(path)).status,403);
 }finally{s.sql.close()}
});
test('compact timeline navigation groups calendar, actions and module links without duplicating IDs or exposing disabled modules',async()=>{
 const s=setup();try{
 await update(s,{periodicals:true,personnel:true});await grant(s,'user',{production:true,comments:true,personnel:true});await grant(s,'display',{production:true,periodicals:true});
 for(const role of ['owner','user','display']){
  const h=await (await s.call('/','GET',undefined,role)).text();
  const header=h.match(/<header class="topbar pp-topbar">[\s\S]*?<\/header>/)?.[0];assert.ok(header);
  const nav=h.match(/<nav id="ppModuleNav"[\s\S]*?<\/nav>/)?.[0];assert.ok(nav);
  assert.match(header,/pp-date-controls/);assert.match(header,/pp-action-controls/);assert.match(header,/id="showCapacity"/);
  assert.doesNotMatch(header,/href="\/(materials|purchases|periodicals|personnel|messenger)"|id="showMachines"|id="showOrderList"/);
  for(const id of ['prev','today','next','week','day','timelineView','boardView','ppNavToggle','ppNavClose','showCapacity'])assert.equal((h.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id+' '+role);
  if(role==='owner'){assert.match(nav,/id="showMachines"/);assert.match(nav,/id="showOrderList"/);assert.match(nav,/href="\/settings"/);assert.match(header,/id="showPeriodicals"/);assert.match(header,/id="showPersonnel"/);assert.match(header,/id="timelineLock"/)}
  if(role==='user'){assert.doesNotMatch(nav,/href="\/settings"|href="\/materials"|href="\/periodicals"/);assert.match(nav,/href="\/personnel"/);assert.doesNotMatch(header,/id="timelineLock"|id="newOrder"/)}
  if(role==='display'){assert.doesNotMatch(nav,/id="showMachines"|id="showOrderList"|href="\/personnel"|href="\/settings"/);assert.match(nav,/href="\/periodicals"/);assert.doesNotMatch(header,/id="unreadOverview"|id="newOrder"/)}
  for(const script of h.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(script[1]));
 }
 }finally{s.sql.close()}
});

test('AdressManager has independent global and personal permissions, protected assets and no upload endpoint',async()=>{
 const s=setup();try{
  const paths=['/adressmanager/','/adressmanager/assets/index-test.js','/adressmanager/AdressManager_InDesign.jsx','/api/v2/adressmanager/access'];
  let hits=0;const assets={async fetch(req){hits++;assert.equal(req.headers.get('cookie'),null);return new Response('synthetic asset')}};
  for(const path of paths)assert.equal((await s.call(path,'GET',undefined,'owner',{assets})).status,403);
  assert.equal(hits,0);
  assert.equal((await update(s,{adressmanager:true})).status,200);
  assert.equal((await grant(s,'display',{adressmanager:true})).status,422);
  assert.equal((await grant(s,'user',{adressmanager:true,production:true})).status,200);
  for(const path of paths){
   assert.equal((await s.call(path,'GET',undefined,'user',{assets})).status,200,path);
   assert.equal((await s.call(path,'GET',undefined,'admin',{assets})).status,403,path);
   assert.equal((await s.call(path,'GET',undefined,'display',{assets})).status,403,path);
   assert.equal((await s.call(path,'GET',undefined,null,{assets})).status,403,path);
  }
  assert.equal(hits,3);
  assert.match(await (await s.call('/preview-21','GET',undefined,'user')).text(),/href="\/adressmanager\/"/);
  assert.doesNotMatch(await (await s.call('/','GET',undefined,'display')).text(),/href="\/adressmanager\/"/);
  const page=await s.call('/adressmanager/','GET',undefined,'user',{assets});
  assert.equal(page.headers.get('cache-control'),'no-store');assert.match(page.headers.get('content-security-policy'),/connect-src https:\/\/[^ ]+\/api\/v2\/adressmanager\/access/);
  assert.equal((await s.call('/adressmanager/assets/source.map','GET',undefined,'user',{assets})).status,404);
  assert.equal((await s.call('/api/v2/adressmanager/upload','POST',{secret:'fiction'},'user',{assets})).status,405);
  assert.equal((await s.call('/adressmanager/','GET',undefined,'user')).status,503);
  assert.equal((await update(s,{adressmanager:false,toolsammlung:false})).status,200);
  assert.equal((await s.call('/api/v2/adressmanager/access','GET',undefined,'user',{assets})).status,403);
  assert.equal((await s.call('/adressmanager/locked','GET',undefined,'user')).status,200);
 }finally{s.sql.close()}
});
test('AdressManager grant is cleared on DISPLAY role downgrade and not restored by later upgrade',async()=>{
 const s=setup();try{
  assert.equal((await update(s,{adressmanager:true})).status,200);
  assert.equal((await grant(s,'user',{adressmanager:true})).status,200);
  const accountsApi='/api/v2/test/accounts';
  const get=async()=> (await (await s.call(accountsApi)).json()).users.find(x=>x.email==='user@example.test');
  let u=await get();
  assert.equal((await s.call(accountsApi,'PUT',{email:u.email,initials:u.initials,role:'display',active:true,revision:u.revision})).status,200);
  assert.equal((await getUsers(s)).users.find(x=>x.email===u.email).modules.adressmanager,false);
  u=await get();assert.equal((await s.call(accountsApi,'PUT',{email:u.email,initials:u.initials,role:'user',active:true,revision:u.revision})).status,200);
  assert.equal((await s.call('/api/v2/adressmanager/access','GET',undefined,'user')).status,403);
 }finally{s.sql.close()}
});

test('Toolsammlung protects catalog, downloads and installation; role downgrade revokes access',async()=>{
 const s=setup();try{
  const path='/toolsammlung/',download='/toolsammlung/download/qr',install='/toolsammlung/install/qr';
  for(const p of [path,download,install])assert.equal((await s.call(p)).status,403);
  assert.equal((await update(s,{toolsammlung:true})).status,200);
  assert.equal((await grant(s,'display',{toolsammlung:true})).status,422);
  assert.equal((await grant(s,'user',{production:true,toolsammlung:true})).status,200);
  for(const role of ['admin','display',null,'unknown'])for(const p of [path,download,install])assert.equal((await s.call(p,'GET',undefined,role)).status,403);
  const ownerPage=await s.call(path),ownerHtml=await ownerPage.text();
  assert.equal(ownerPage.headers.get('cache-control'),'no-store');assert.match(ownerHtml,/Originalskripte installieren/);assert.match(ownerHtml,/QR-Generator/);assert.match(ownerHtml,/Nicht produktionsfreigegeben/);
  const page=await (await s.call(path,'GET',undefined,'user')).text();assert.doesNotMatch(page,/Originalskripte installieren/);assert.match(page,/Noch nicht installiert/);
  for(const script of ownerHtml.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(script[1]));
  assert.match(await (await s.call('/preview-21','GET',undefined,'user')).text(),/href="\/toolsammlung\/"/);
  assert.doesNotMatch(await (await s.call('/','GET',undefined,'display')).text(),/href="\/toolsammlung\/"/);
  assert.equal((await s.call(download,'GET',undefined,'user')).status,404);
  assert.equal((await s.call('/toolsammlung/download/unknown','GET',undefined,'user')).status,404);
  assert.equal((await s.call(download+'?x=1','GET',undefined,'user')).status,404);
  assert.equal((await s.call(download,'POST',{},'user')).status,405);
  assert.equal((await s.call(install,'PUT',new Uint8Array(1),'user',{binary:true})).status,403);
  assert.equal((await s.call(install,'PUT',new Uint8Array(1),'owner',{binary:true,noHeader:true})).status,415);
  assert.equal((await s.call(install,'PUT',new Uint8Array(46324),'owner',{binary:true})).status,422);
  assert.equal(s.sql.prepare('SELECT count(*) n FROM test_tools_files').get().n,0);
  const accountsApi='/api/v2/test/accounts';
  const get=async()=> (await (await s.call(accountsApi)).json()).users.find(x=>x.email==='user@example.test');
  let u=await get();
  assert.equal((await s.call(accountsApi,'PUT',{email:u.email,initials:u.initials,role:'display',active:true,revision:u.revision})).status,200);
  assert.equal((await getUsers(s)).users.find(x=>x.email===u.email).modules.toolsammlung,false);
  u=await get();assert.equal((await s.call(accountsApi,'PUT',{email:u.email,initials:u.initials,role:'user',active:true,revision:u.revision})).status,200);
  assert.equal((await s.call(path,'GET',undefined,'user')).status,403);
  assert.equal((await update(s,{toolsammlung:false})).status,200);
  assert.equal((await s.call(path)).status,403);
 }finally{s.sql.close()}
});

test('Original JSX installation and bytes round-trip (private local fixture only)',{skip:!process.env.PP_TOOLS_ORIGINALS},async()=>{
 const {catalog}=await import('../src/tools-catalog-21.js');
 const s=setup();try{
  assert.equal((await update(s,{toolsammlung:true})).status,200);
  assert.equal((await grant(s,'user',{toolsammlung:true})).status,200);
  for(const tool of catalog){
   const b=readFileSync(process.env.PP_TOOLS_ORIGINALS+'/'+tool.filename);
   assert.equal((await s.call('/toolsammlung/install/'+tool.id,'PUT',b,'owner',{binary:true})).status,204,tool.id);
   const r=await s.call('/toolsammlung/download/'+tool.id,'GET',undefined,'user');
   assert.equal(r.status,200);assert.equal(r.headers.get('content-disposition'),'attachment; filename="'+tool.filename+'"');
   assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(Buffer.from(await r.arrayBuffer()),b);
  }
  assert.equal(s.sql.prepare('SELECT count(*) n FROM test_tools_files').get().n,catalog.length);
  const page=await (await s.call('/toolsammlung/','GET',undefined,'user')).text();
  assert.equal((page.match(/class="download"/g)||[]).length,catalog.length);
  s.sql.prepare("UPDATE test_tools_files SET content_base64='YQ==' WHERE id='qr'").run();
  assert.equal((await s.call('/toolsammlung/download/qr','GET',undefined,'user')).status,503);
  assert.equal((await update(s,{toolsammlung:false})).status,200);
  assert.equal((await s.call('/toolsammlung/download/blank','GET',undefined,'user')).status,403);
 }finally{s.sql.close()}
});

import {buildPdfStudioAssets} from '../scripts/pdf-studio-assets.mjs';
test('protected PDF Studio UI, isolated local backend, explicit grants and revocation',async()=>{
 const s=setup();
 try{
  const pdfAssets=await buildPdfStudioAssets(),url='/pdf-studio/',access='/api/v2/pdf-studio/access';
  const get=(path,role='owner')=>s.call(path,'GET',undefined,role,{pdfAssets});
  for(const path of [url,url+'app.js',access]){
   for(const role of [null,'display','user','admin'])assert.equal((await get(path,role)).status,403);
  }
  assert.ok((await (await get('/')).text()).includes('href="/pdf-studio/"'));
  const page=await get(url);
  assert.match(page.headers.get('content-security-policy'),/127\.0\.0\.1:8766/);
  assert.match(await page.text(),/ppPair/);
  for(const path of Object.keys(pdfAssets)){
   assert.equal((await get(path)).status,200,path);
   if(path.endsWith('js')&&!path.endsWith('connection.mjs'))assert.match(pdfAssets[path],/studioFetch as fetch/);
  }
  assert.equal((await get(url+'service.py')).status,404);
  assert.equal((await s.call(url+'api/inspect','POST',{})).status,405);
  assert.equal((await grant(s,'display',{pdfstudio:true})).status,422);
  assert.equal((await grant(s,'user',{pdfstudio:true,production:false,comments:false})).status,200);
  assert.ok((await (await get('/','user')).text()).includes('/pdf-studio/'));
  const key=async role=>(await (await get(access,role)).json()).workspace;
  assert.match(await key('user'),/^[a-f0-9]{64}$/);
  assert.notEqual(await key('user'),await key('owner'));
  assert.equal((await grant(s,'user',{pdfstudio:false})).status,200);
  assert.equal((await get(access,'user')).status,403);
  assert.equal((await grant(s,'user',{pdfstudio:true})).status,200);
  assert.equal((await changeAccount(s,'user',{role:'display'})).status,200);
  assert.equal((await get(url,'user')).status,403);
  assert.equal((await update(s,{pdfstudio:false})).status,200);
  assert.equal((await get(access)).status,403);
 }finally{s.sql.close()}
});
