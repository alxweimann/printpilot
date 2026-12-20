// Serialized isolated lifecycle service. Only a trusted, verified IdP subject
// can create an identity. The browser never supplies a provider or subject.
import {marker,validMatrixConfig,validMatrixId,binding} from './authorization-db.mjs';
import {reconcileMatrixRevocations} from './revocation.mjs';
const one=async(db,s,...args)=>(await db.prepare(s).bind(...args).all()).results?.[0];
const many=async(db,s,...args)=>(await db.prepare(s).bind(...args).all()).results;
const run=async(db,s,...args)=>(await db.prepare(s).bind(...args).run()).meta?.changes;
const norm=e=>typeof e==='string'&&e.length<=254?e.trim().toLowerCase():'';
const ext=r=>({provider:r.sso_provider,subject:r.sso_subject});
export function makeMatrixLifecycle(db,admin,config){
 if(!validMatrixConfig(config)||!/^oidc-[a-zA-Z0-9_-]+$/.test(config.provider||''))throw Error('Invalid lifecycle configuration');
 const record=e=>one(db,'SELECT * FROM test_matrix_identities WHERE email=?',e);
 const permitted=e=>one(db,'SELECT * FROM test_matrix_permitted_users WHERE email=?',e);
 const mapped=r=>r&&r.sso_provider===config.provider&&typeof r.sso_subject==='string'&&validMatrixId(r.matrix_user_id,config.serverName);
 async function exclusive(fn){
  if(!(await one(db,'SELECT marker FROM printpilot_test_environment WHERE id=1 AND marker=?',marker)))throw Error('Not test database');
  const owner=crypto.randomUUID();
  if(await run(db,'INSERT OR IGNORE INTO test_matrix_lifecycle_lock(id,owner) VALUES(1,?)',owner)!==1)return {status:'busy'};
  try{return await fn()}finally{await run(db,'DELETE FROM test_matrix_lifecycle_lock WHERE id=1 AND owner=?',owner)}
 }
 async function activate(row,person){
  // Revoked accounts require a separate explicit SUPERADMIN reactivation.
  try{
   if(!mapped(row)||!person||row.revocation_state!=='provisioning')return {status:'denied'};
   const result=await admin.provision(row.matrix_user_id,{...ext(row),initials:person.initials});
   if(result?.active!==true)throw Error('Activation not confirmed');
   const done=await run(db,"UPDATE test_matrix_identities SET enabled=1,revocation_state='active' WHERE email=? AND matrix_user_id=? AND revocation_state='provisioning' AND EXISTS(SELECT 1 FROM test_matrix_permitted_users WHERE email=?)",row.email,row.matrix_user_id,row.email);
   if(done!==1)throw Error('Permission changed during activation');
   return {status:'active'};
  }catch{
   await run(db,"UPDATE test_matrix_identities SET enabled=0,revocation_state='pending' WHERE email=? AND matrix_user_id=? AND revocation_state IN ('provisioning','active')",row.email,row.matrix_user_id);
   return {status:'pending'};
  }
 }
 async function ensureAccount({email,subject}={}){
  email=norm(email);
  if(!email||typeof subject!=='string'||!subject||subject.length>255||/[\x00-\x1f\x7f]/.test(subject))return {status:'denied'};
  return exclusive(async()=>{
   const person=await permitted(email);if(!person)return {status:'denied'};
   let row=await record(email);
   if(row){
    if(!mapped(row)||row.sso_subject!==subject)return {status:'denied'};
    if(row.revocation_state==='active'&&row.enabled===1)return {status:'active'};
    if(row.revocation_state!=='provisioning')return {status:row.revocation_state};
   }else{
    const id='@pp_'+crypto.randomUUID().replaceAll('-','')+':'+config.serverName;
    const added=await run(db,"INSERT OR IGNORE INTO test_matrix_identities(email,matrix_user_id,enabled,revocation_state,sso_provider,sso_subject) SELECT ?,?,0,'provisioning',?,? WHERE EXISTS(SELECT 1 FROM test_matrix_permitted_users WHERE email=?)",email,id,config.provider,subject,email);
    if(added!==1)return {status:'denied'};
    row=await record(email);
   }
   return activate(row,person);
  });
 }
 async function reactivate(email){
  email=norm(email);
  return exclusive(async()=>{
   const row=await record(email),person=await permitted(email);
   if(!mapped(row)||!person||row.revocation_state!=='revoked')return {status:'denied'};
   if(await run(db,"UPDATE test_matrix_identities SET revocation_state='provisioning' WHERE email=? AND revocation_state='revoked' AND EXISTS(SELECT 1 FROM test_matrix_permitted_users WHERE email=?)",email,email)!==1)return {status:'denied'};
   return activate(await record(email),person);
  });
 }
 async function processDevices(){
  const rows=await many(db,"SELECT b.*,m.matrix_user_id,m.sso_provider,m.sso_subject FROM test_matrix_device_bindings b JOIN test_matrix_identities m ON m.email=b.email WHERE b.revoke_pending=1");
  const results=[];
  for(const row of rows){
   try{
    if(!mapped(row))throw Error('Unmanaged device');
    // Keep an in-flight exchange reservation until it completes/expires.
    if(await one(db,'SELECT 1 FROM test_matrix_login_attempts WHERE binding_id=? AND claimed=1 AND expires_at>unixepoch()',row.binding_id))throw Error('Exchange in progress');
    const proof=await admin.revokeDevice(row.matrix_user_id,row.matrix_device_id,ext(row));
    if(proof?.revoked!==true)throw Error('Missing proof');
    await run(db,'UPDATE test_matrix_device_bindings SET revoke_pending=0 WHERE binding_id=? AND enabled=0',row.binding_id);
    results.push({bindingId:row.binding_id,status:'revoked'});
   }catch{results.push({bindingId:row.binding_id,status:'pending'})}
  }
  return results;
 }
 async function revokeDevice(email,bindingId){
  email=norm(email);
  if(!binding.test(bindingId||''))return {status:'denied'};
  return exclusive(async()=>{
   const row=await record(email);
   if(!mapped(row))return {status:'denied'};
   const existing=await one(db,'SELECT * FROM test_matrix_device_bindings WHERE email=? AND binding_id=?',email,bindingId);
   if(!existing)return {status:'denied'};
   if(existing.enabled===0&&existing.revoke_pending===0)return {status:'revoked'};
   await run(db,'UPDATE test_matrix_device_bindings SET enabled=0,revoke_pending=1 WHERE email=? AND binding_id=?',email,bindingId);
   await run(db,'DELETE FROM test_matrix_login_attempts WHERE binding_id=? AND claimed=0',bindingId);
   const results=await processDevices();
   return {status:results.find(d=>d.bindingId===bindingId)?.status??'pending'};
  });
 }
 async function reconcile(){
  return exclusive(async()=>{
   const accounts=await reconcileMatrixRevocations(db,admin,config);
   for(const a of accounts.filter(a=>a.status==='revoked'))await run(db,'UPDATE test_matrix_device_bindings SET revoke_pending=0 WHERE email=? AND enabled=0',a.email);
   return {status:'complete',accounts,devices:await processDevices()};
  });
 }
 async function roster(){
  const rows=await many(db,"SELECT u.email,u.initials,u.role,u.active, m.matrix_user_id,m.revocation_state,m.enabled, EXISTS(SELECT 1 FROM test_matrix_permitted_users p WHERE p.email=u.email) AS permitted FROM users u LEFT JOIN test_matrix_identities m ON m.email=u.email ORDER BY u.initials");
  return rows.map(({email,initials,role,active,matrix_user_id,revocation_state,enabled,permitted})=>({email,initials,role,active:active===1,userId:matrix_user_id,status:revocation_state??'unprovisioned',enabled:enabled===1,permitted:permitted===1}));
 }
 async function devices(email){
  email=norm(email);
  return (await many(db,'SELECT binding_id,matrix_device_id,enabled,revoke_pending,expires_at,store_ready FROM test_matrix_device_bindings WHERE email=? ORDER BY expires_at DESC',email)).map(d=>({bindingId:d.binding_id,deviceId:d.matrix_device_id,status:d.revoke_pending?'pending':d.enabled?'active':'revoked',expiresAt:d.expires_at,storeReady:d.store_ready===1}));
 }
 async function ownsIdentity({email,subject}={}){
  const row=await record(norm(email));
  return !!mapped(row)&&typeof subject==='string'&&row.sso_subject===subject;
 }
 return Object.freeze({ensureAccount,reactivate,revokeDevice,reconcile,roster,devices,ownsIdentity});
}
