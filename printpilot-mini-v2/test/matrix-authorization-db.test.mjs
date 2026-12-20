import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {readMatrixAuthorization} from '../matrix/authorization-db.mjs';
const config={homeserver:'https://matrix.test',serverName:'matrix.test'};
function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
 const dir=new URL('../migrations/',import.meta.url);
 for(const name of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(name,dir),'utf8'));
 for(const name of ['v21-test-seed.sql','v21-test-user-modules.sql'])sql.exec(readFileSync(new URL('../scripts/'+name,import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../matrix/test-authorization-schema.sql',import.meta.url),'utf8'));
 const contexts={};
 for(const [i,name,role] of [[1,'owner','admin'],[2,'manager','admin'],[3,'staff','user'],[4,'display','display'],[5,'unmapped','user']]){
  const email=name+'@example.test',id='00000000-0000-4000-8000-'+String(i).padStart(12,'0');
  contexts[name]={email,bindingId:id};sql.prepare('INSERT INTO users(email,role,initials) VALUES(?,?,?)').run(email,role,'X'+i);
  if(name!=='unmapped'){
   sql.prepare('INSERT INTO test_matrix_identities(email,matrix_user_id,enabled) VALUES(?,?,1)').run(email,'@'+name+':matrix.test');
   sql.prepare('INSERT INTO test_matrix_device_bindings(binding_id,email,matrix_device_id,enabled,expires_at) VALUES(?,?,?,1,unixepoch()+3600)').run(id,email,'device-'+i);
  }
 }
 sql.exec("INSERT INTO test_superadmins(email) VALUES('owner@example.test'); UPDATE test_module_config SET messenger=1; INSERT INTO test_user_module_grants(email,messenger,updated_by) VALUES ('staff@example.test',1,'owner'),('display@example.test',1,'owner'),('unmapped@example.test',1,'owner')");
 const db={prepare(source){const stmt=sql.prepare(source);return {bind(...args){return {async all(){return {results:stmt.all(...args)}}}}}}};
 return {sql,contexts,access:(name,override={},cfg=config)=>readMatrixAuthorization(db,{...contexts[name],...override},cfg)};
}
test('Matrix grant reuses real PrintPilot global and individual rights; directory has only provisioned allowed staff',async()=>{
 const x=fixture();try{
  assert.deepEqual(await x.access('staff'),{allowed:true,homeserver:config.homeserver,userId:'@staff:matrix.test',deviceId:'device-3',people:[{id:'@owner:matrix.test',label:'X1'}]});
  assert.equal((await x.access('owner')).allowed,true);
  for(const name of ['manager','display','unmapped'])assert.deepEqual(await x.access(name),{allowed:false});
  assert.deepEqual(await x.access('staff',{bindingId:x.contexts.owner.bindingId}),{allowed:false});
  x.sql.exec("INSERT INTO test_user_module_grants(email,messenger,updated_by) VALUES ('manager@example.test',1,'owner')");
  assert.equal((await x.access('manager')).allowed,true);assert.equal((await x.access('staff')).people.length,2);
  x.sql.exec('UPDATE test_module_config SET messenger=0');assert.deepEqual(await x.access('owner'),{allowed:false});assert.deepEqual(await x.access('staff'),{allowed:false});
 }finally{x.sql.close()}
});
test('revocation, expiry, inactive employee or mismatched Matrix identity stop grants without affecting other staff',async()=>{
 const x=fixture();try{
  x.sql.exec("UPDATE users SET active=0 WHERE email='staff@example.test'");
  assert.deepEqual(await x.access('staff'),{allowed:false});assert.equal((await x.access('owner')).people.length,0);
  x.sql.exec("UPDATE users SET active=1 WHERE email='staff@example.test'; UPDATE test_user_module_grants SET messenger=0 WHERE email='staff@example.test'");
  assert.deepEqual(await x.access('staff'),{allowed:false});
  x.sql.exec("UPDATE test_user_module_grants SET messenger=1 WHERE email='staff@example.test'; UPDATE test_matrix_device_bindings SET expires_at=unixepoch()-1 WHERE email='staff@example.test'");
  assert.deepEqual(await x.access('staff'),{allowed:false});
  x.sql.exec("UPDATE test_matrix_device_bindings SET expires_at=unixepoch()+3600,enabled=0 WHERE email='staff@example.test'");
  assert.deepEqual(await x.access('staff'),{allowed:false});
  x.sql.exec("UPDATE test_matrix_device_bindings SET enabled=1 WHERE email='staff@example.test'; UPDATE test_matrix_identities SET matrix_user_id='@staff:foreign.test' WHERE email='staff@example.test'");
  assert.deepEqual(await x.access('staff'),{allowed:false});assert.deepEqual(await x.access('owner'),{allowed:false});
  assert.deepEqual(await x.access('staff',{}, {...config,homeserver:'http://matrix.test'}),{allowed:false});
 }finally{x.sql.close()}
});
