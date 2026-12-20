import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {makeMatrixLifecycle} from '../matrix/lifecycle.mjs';
import {makeMatrixAdminHttp} from '../matrix/admin-http.mjs';
import {makeMatrixTestRuntime} from '../matrix/test-runtime.mjs';
const config={homeserver:'https://matrix.test',serverName:'matrix.test',provider:'oidc-test',appOrigin:'https://printpilot.test'};
const email='staff@example.test',identity={email,subject:'verified-subject'};
function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
 const dir=new URL('../migrations/',import.meta.url);
 for(const name of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(name,dir),'utf8'));
 for(const name of ['v21-test-seed.sql','v21-test-user-modules.sql'])sql.exec(readFileSync(new URL('../scripts/'+name,import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../matrix/test-authorization-schema.sql',import.meta.url),'utf8'));
 sql.exec("UPDATE test_module_config SET messenger=1; INSERT INTO users(email,role,initials) VALUES('staff@example.test','user','ST'),('display@example.test','display','DI'); INSERT INTO test_user_module_grants(email,messenger,updated_by) VALUES ('staff@example.test',1,'test'),('display@example.test',1,'test')");
 const db={prepare(source){const stmt=sql.prepare(source);return {bind(...args){return {async all(){return {results:stmt.all(...args)}},async run(){return {meta:{changes:Number(stmt.run(...args).changes)}}}}}}}};
 const calls=[],admin={async provision(id,x){calls.push(['provision',id,x]);return {active:true}},async lockAndRevoke(id,x){calls.push(['lock',id,x]);return {locked:true}},async revokeDevice(id,d,x){calls.push(['device',id,d,x]);return {revoked:true}}};
 const svc=makeMatrixLifecycle(db,admin,config);
 return {sql,db,admin,calls,svc};
}
test('automatic SSO provisioning uses verified subject, denies display, never reassigns identities',async()=>{
 const x=fixture();try{
 assert.equal((await x.svc.ensureAccount({email:'display@example.test',subject:'display'})).status,'denied');
 assert.equal((await x.svc.ensureAccount({email})).status,'denied');
 assert.equal((await x.svc.ensureAccount(identity)).status,'active');
 assert.equal((await x.svc.ensureAccount(identity)).status,'active');assert.equal(x.calls.length,1);
 assert.equal((await x.svc.ensureAccount({...identity,subject:'different-user'})).status,'denied');
 assert.match(x.calls[0][1],/^@pp_[a-f0-9]{32}:matrix.test$/);
 assert.equal(x.calls[0][2].subject,identity.subject);
 }finally{x.sql.close()}
});
test('revocation survives immediate regrant, reconciliation failure and explicit reactivation',async()=>{
 const x=fixture();try{
 await x.svc.ensureAccount(identity);
 x.sql.exec('UPDATE test_module_config SET messenger=0; UPDATE test_module_config SET messenger=1');
 assert.equal((await x.svc.ensureAccount(identity)).status,'pending');
 const original=x.admin.lockAndRevoke;x.admin.lockAndRevoke=async()=>{throw Error('offline')};
 assert.equal((await x.svc.reconcile()).accounts[0].status,'pending');
 x.admin.lockAndRevoke=original;
 assert.equal((await x.svc.reconcile()).accounts[0].status,'revoked');
 assert.equal((await x.svc.ensureAccount(identity)).status,'revoked');
 assert.equal((await x.svc.reactivate(email)).status,'active');
 assert.equal(x.calls.filter(c=>c[0]==='provision').length,2);
 }finally{x.sql.close()}
});
test('provisioning loses race against module revocation and no account becomes locally active',async()=>{
 const x=fixture();try{
 x.admin.provision=async()=>{x.sql.exec('UPDATE test_module_config SET messenger=0; UPDATE test_module_config SET messenger=1');return {active:true}};
 assert.equal((await x.svc.ensureAccount(identity)).status,'pending');
 assert.equal(x.sql.prepare('SELECT enabled FROM test_matrix_identities').get().enabled,0);
 assert.equal((await x.svc.reconcile()).accounts[0].status,'revoked');
 }finally{x.sql.close()}
});
test('device revoke waits for claimed exchange, revokes single Matrix device and retries',async()=>{
 const x=fixture();try{
 await x.svc.ensureAccount(identity);const id=x.calls[0][1],bindingId=crypto.randomUUID(),other=crypto.randomUUID(),state=crypto.randomUUID();
 x.sql.prepare('INSERT INTO test_matrix_device_bindings(binding_id,email,matrix_device_id,enabled,expires_at) VALUES(?,?,?,1,unixepoch()+500)').run(bindingId,email,'device-a');
 x.sql.prepare('INSERT INTO test_matrix_device_bindings(binding_id,email,matrix_device_id,enabled,expires_at) VALUES(?,?,?,1,unixepoch()+500)').run(other,email,'device-b');
 x.sql.prepare('INSERT INTO test_matrix_login_attempts(state_id,binding_id,email,matrix_user_id,matrix_device_id,new_binding,claimed,expires_at) VALUES(?,?,?,?,?,0,1,unixepoch()+500)').run(state,bindingId,email,id,'device-a');
 assert.equal((await x.svc.revokeDevice(email,bindingId)).status,'pending');
 assert.equal(x.calls.length,1);x.sql.prepare('DELETE FROM test_matrix_login_attempts WHERE state_id=?').run(state);
 assert.equal((await x.svc.reconcile()).devices[0].status,'revoked');
 assert.equal(x.calls[1][2],'device-a');assert.equal((await x.svc.devices(email)).find(d=>d.bindingId===other).status,'active');
 }finally{x.sql.close()}
});
test('admin HTTP only lets SUPERADMIN invoke lifecycle and audit is persisted without identity secrets',async()=>{
 const x=fixture();try{
 const http=makeMatrixAdminHttp(x.svc,config.appOrigin,x.db),owner={email:'owner@example.test',superadmin:true},r=(origin=config.appOrigin)=>new Request(config.appOrigin+'/api/v2/test/matrix',{method:'POST',headers:{origin,'content-type':'application/json','x-requested-with':'PrintPilotMini'},body:JSON.stringify({action:'reconcile'})});
 assert.equal((await http(r(),{...owner,superadmin:false})).status,403);
 assert.equal((await http(r('https://evil.test'),owner)).status,403);
 assert.equal((await http(r(),owner)).status,200);
 assert.equal(x.sql.prepare("SELECT count(*) n FROM audit_log WHERE entity_type='matrix-admin'").get().n,2);
 assert.equal(makeMatrixTestRuntime({DB:x.db},config.appOrigin),null);
 }finally{x.sql.close()}
});
test('immutable subject must match on every managed broker call, not just provisioning',async()=>{
 const x=fixture();try{
 await x.svc.ensureAccount(identity);
 const {makeMatrixBrokerHttp}=await import('../matrix/broker-http.mjs');
 let authorized=0;
 const http=makeMatrixBrokerHttp({async authorize(){authorized++;return {allowed:true}}},config.appOrigin,{lifecycle:x.svc});
 const call=subject=>http(new Request(config.appOrigin+'/api/matrix/authorize',{method:'POST',headers:{origin:config.appOrigin,'content-type':'application/json','x-requested-with':'PrintPilot'},body:'{}'}),{access:{async getIdentity(){return {email,user_uuid:subject}}}});
 assert.equal((await call('wrong-subject')).status,403);assert.equal(authorized,0);
 assert.equal((await call(identity.subject)).status,200);assert.equal(authorized,1);
 }finally{x.sql.close()}
});
