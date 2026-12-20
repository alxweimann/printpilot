import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {makeMatrixLoginBroker} from '../matrix/login-broker.mjs';
import {makeMatrixBrokerHttp} from '../matrix/broker-http.mjs';
import {reconcileMatrixRevocations} from '../matrix/revocation.mjs';
const config={homeserver:'https://matrix.test',serverName:'matrix.test',appOrigin:'https://printpilot.test'};
const email='staff@example.test',context={email};
function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
 const dir=new URL('../migrations/',import.meta.url);
 for(const name of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(name,dir),'utf8'));
 for(const name of ['v21-test-seed.sql','v21-test-user-modules.sql'])sql.exec(readFileSync(new URL('../scripts/'+name,import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../matrix/test-authorization-schema.sql',import.meta.url),'utf8'));
 sql.exec("UPDATE test_module_config SET messenger=1; INSERT INTO users(email,role,initials) VALUES('staff@example.test','user','ST'); INSERT INTO test_user_module_grants(email,messenger,updated_by) VALUES ('staff@example.test',1,'test'); INSERT INTO test_matrix_identities(email,matrix_user_id,enabled) VALUES('staff@example.test','@staff:matrix.test',1)");
 const db={prepare(source){const stmt=sql.prepare(source);return {bind(...args){return {async all(){return {results:stmt.all(...args)}},async run(){return {meta:{changes:Number(stmt.run(...args).changes)}}}}}}}};
 const issued=new Map(),revoked=[];
 const matrix={async login(t,d){const user=t==='wrong'?'@other:matrix.test':'@staff:matrix.test';issued.set(t,{user_id:user,device_id:d});return {...issued.get(t),access_token:t}},async whoami(t){return issued.get(t)},async logout(t){issued.delete(t);revoked.push(t)}};
 const broker=makeMatrixLoginBroker(db,matrix,config);
 return {sql,db,matrix,broker,revoked};
}
test('broker consumes state once, verifies identity, remembers the same device and never stores tokens',async()=>{
 const x=fixture();try{
  const begin=await x.broker.begin(context);assert.equal(begin.allowed,true);
  assert.equal(new URL(begin.ssoUrl).origin,config.homeserver);
  const grant=await x.broker.exchange(context,{state:begin.state,loginToken:'test-token'});
  assert.equal(grant.allowed,true);assert.equal(grant.grant.allowNewStore,true);
  assert.equal((await x.broker.exchange(context,{state:begin.state,loginToken:'test-token'})).allowed,false);
  const bound={email,bindingId:grant.bindingId};
  assert.equal((await x.broker.confirmStore(bound)).allowed,true);
  const again=await x.broker.begin(bound);
  const second=await x.broker.exchange(bound,{state:again.state,loginToken:'second-token'});
  assert.equal(second.grant.allowNewStore,false);assert.equal(second.grant.deviceId,grant.grant.deviceId);
  assert.equal(x.sql.prepare('SELECT count(*) n FROM test_matrix_login_attempts').get().n,0);
  assert.ok(!JSON.stringify(x.sql.prepare('SELECT * FROM test_matrix_device_bindings').all()).includes('test-token'));
 }finally{x.sql.close()}
});
test('wrong Matrix account and rights changed while exchanging a token are denied and newly issued tokens revoked',async()=>{
 const x=fixture();try{
  const begin=await x.broker.begin(context);assert.equal((await x.broker.exchange(context,{state:begin.state,loginToken:'wrong'})).allowed,false);
  assert.deepEqual(x.revoked,['wrong']);
  const next=await x.broker.begin(context),original=x.matrix.whoami;
  x.matrix.whoami=async t=>{x.sql.exec('UPDATE test_module_config SET messenger=0');return original(t)};
  assert.equal((await x.broker.exchange(context,{state:next.state,loginToken:'race'})).allowed,false);assert.deepEqual(x.revoked,['wrong','race']);
  assert.equal(x.sql.prepare('SELECT count(*) n FROM test_matrix_device_bindings').get().n,0);
 }finally{x.sql.close()}
});
test('remote revocation persists pending on failure, retries, and does not silently unlock on regrant',async()=>{
 const x=fixture();try{
  const b=await x.broker.begin(context),g=await x.broker.exchange(context,{state:b.state,loginToken:'t'});
  x.sql.exec('UPDATE test_module_config SET messenger=0');
  assert.equal((await x.broker.authorize({email,bindingId:g.bindingId})).allowed,false);
  assert.deepEqual(await reconcileMatrixRevocations(x.db,{async lockAndRevoke(){throw Error('offline')}},config),[{email,status:'pending'}]);
  x.sql.exec('UPDATE test_module_config SET messenger=1');
  assert.equal((await x.broker.begin(context)).allowed,false);
  assert.deepEqual(await reconcileMatrixRevocations(x.db,{async lockAndRevoke(id){assert.equal(id,'@staff:matrix.test');return {locked:true}}},config),[{email,status:'revoked'}]);
  assert.equal(x.sql.prepare('SELECT enabled FROM test_matrix_device_bindings').get().enabled,0);
  assert.equal((await x.broker.begin(context)).allowed,false);
 }finally{x.sql.close()}
});
test('HTTP broker requires trusted Access context, origin, allowed payload and protects device binding in HttpOnly cookie',async()=>{
 const x=fixture();try{
  const http=makeMatrixBrokerHttp(x.broker,config.appOrigin),trusted={access:{async getIdentity(){return {email}}}};
  const req=(action,payload={},more={})=>new Request(config.appOrigin+'/api/matrix/'+action,{method:'POST',headers:{origin:config.appOrigin,'x-requested-with':'PrintPilot','content-type':'application/json',...more},body:JSON.stringify(payload)});
  assert.equal((await http(req('begin',{}, {'cf-access-authenticated-user-email':email}),{})).status,403);
  assert.equal((await http(req('begin',{email}),trusted)).status,400);
  assert.equal((await http(req('begin',{}, {origin:'https://evil.test'}),trusted)).status,403);
  const b=await (await http(req('begin'),trusted)).json();assert.equal(b.allowed,true);
  const r=await http(req('exchange',{state:b.state,loginToken:'secret'}),trusted);
  assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict/);
  assert.equal(r.headers.get('cache-control'),'no-store');const g=await r.json();assert.equal(g.bindingId,undefined);assert.equal(g.accessToken,'secret');
 }finally{x.sql.close()}
});
test('browser callback removes token and state from URL even for invalid callback',async()=>{
 const {readMatrixLoginCallback,makeBrowserMatrixBroker}=await import('../matrix/broker-browser.mjs');
 let replaced;const history={replaceState(_a,_b,path){replaced=path}},state='00000000-0000-4000-8000-000000000001';
 assert.deepEqual(readMatrixLoginCallback({href:config.appOrigin+'/matrix-login?state='+state+'&loginToken=abc'},history),{state,loginToken:'abc'});
 assert.equal(replaced,'/matrix-login');
 assert.equal(readMatrixLoginCallback({href:config.appOrigin+'/matrix-login?loginToken=abc'},history),null);
 assert.equal(replaced,'/matrix-login');
 const b=makeBrowserMatrixBroker({homeserver:config.homeserver,fetcher:async(path,opts)=>{
  assert.equal(path,'/api/matrix/begin');assert.equal(opts.credentials,'same-origin');assert.equal(opts.redirect,'error');
  return Response.json({allowed:true,ssoUrl:'https://evil.test/_matrix/client/v3/login/sso/redirect'});
 }});
 assert.equal((await b.begin()).allowed,false);
});
