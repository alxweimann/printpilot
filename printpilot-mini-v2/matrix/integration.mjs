// End-to-end test against a disposable, loopback-only Synapse homeserver.
// Fictional accounts, ephemeral credentials. No PrintPilot D1 or Cloudflare.
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {randomBytes,createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createClient} from 'matrix-js-sdk';
import {logger} from 'matrix-js-sdk/lib/logger.js';
import {OnlySignedDevicesIsolationMode} from 'matrix-js-sdk/lib/crypto-api/index.js';
import {makeEncryptedClient} from './e2ee-client.mjs';
import {makeSecurityCenter} from './security-center.mjs';
import {makeChatModel} from './chat-model.mjs';
import {makeMatrixUiSession} from './ui-session.mjs';
import {makeSasSession} from './sas-session.mjs';
import {makeRecoveryKeyAccess} from './recovery-key-access.mjs';
import {openMatrixDeviceSession,deviceStorePrefix} from './browser-device-session.mjs';
import {readMatrixAuthorization} from './authorization-db.mjs';
import {makeMatrixLoginBroker} from './login-broker.mjs';
import {makeMatrixTokenClient,makeSynapseRevocationClient} from './matrix-server-api.mjs';
import {reconcileMatrixRevocations} from './revocation.mjs';
import {makeMatrixLifecycle} from './lifecycle.mjs';
const base=process.env.PP_MATRIX_TEST_URL,secret=process.env.PP_MATRIX_TEST_REGISTRATION;
if(process.env.PP_MATRIX_DISPOSABLE!=='true'||!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(base||'')||!secret||secret.length<32)throw Error('Local disposable test only');
logger.setLevel('silent');
const clients=[];
async function until(fn,label,ms=40000){const end=Date.now()+ms;while(Date.now()<end){let v;try{v=await fn()}catch{}if(v)return v;await new Promise(r=>setTimeout(r,200))}throw Error('Timed out: '+label)}
async function raw(path,opts={}){
 const r=await fetch(base+path,{method:opts.method||'GET',headers:{...(opts.token?{Authorization:'Bearer '+opts.token}:{}),...(opts.body?{'content-type':'application/json'}:{})},...(opts.body?{body:JSON.stringify(opts.body)}:{})});
 return {status:r.status,data:await r.json()};
}
async function account(name,admin=false){
 const password=randomBytes(24).toString('hex'),nonce=(await raw('/_synapse/admin/v1/register')).data.nonce;assert.ok(nonce);
 const mac=createHmac('sha1',secret).update([nonce,name,password,admin?'admin':'notadmin'].join('\0')).digest('hex');
 const result=await raw('/_synapse/admin/v1/register',{method:'POST',body:{nonce,username:name,password,admin,mac}});assert.equal(result.status,200);
 // Shared-secret registration issues a provisional login/device; remove it so the actual first device is unambiguous.
 if(result.data.access_token)assert.equal((await raw('/_matrix/client/v3/logout',{method:'POST',token:result.data.access_token,body:{}})).status,200);
 return {name,password};
}
async function device(a,display,{signed=true,recovery=null,scoped=false}={}){
 const login=await raw('/_matrix/client/v3/login',{method:'POST',body:{type:'m.login.password',identifier:{type:'m.id.user',user:a.name},password:a.password,initial_device_display_name:display}});
 assert.equal(login.status,200);
 const ephemeral=new Map(recovery||[]),keyAccess=scoped?makeRecoveryKeyAccess():null;
 const client=createClient({baseUrl:base,userId:login.data.user_id,deviceId:login.data.device_id,accessToken:login.data.access_token,cryptoCallbacks:keyAccess?.callbacks||{
  async getSecretStorageKey({keys}){for(const id of Object.keys(keys)){if(ephemeral.has(id))return [id,ephemeral.get(id)]}return null},
  cacheSecretStorageKey(id,info,key){ephemeral.set(id,key)}
 }});
 clients.push(client);
 const secure=await makeEncryptedClient(client,new OnlySignedDevicesIsolationMode(),{useIndexedDB:false});
 await client.startClient({initialSyncLimit:20,disablePresence:true});
 await until(()=>client.getSyncState()==='PREPARED'||client.getSyncState()==='SYNCING','initial sync');
 const crypto=client.getCrypto();
 if(signed){
  await crypto.bootstrapCrossSigning({authUploadDeviceSigningKeys:async makeRequest=>makeRequest({type:'m.login.password',identifier:{type:'m.id.user',user:a.name},password:a.password})});
  if(!recovery)await crypto.bootstrapSecretStorage({createSecretStorageKey:()=>crypto.createRecoveryKeyFromPassphrase(),setupNewKeyBackup:true});
  await until(async()=>await crypto.isCrossSigningReady()&&await crypto.isSecretStorageReady()&&(await crypto.getDeviceVerificationStatus(client.getUserId(),client.getDeviceId()))?.signedByOwner,'cross-signing and recovery');
 }
 return {client,secure,token:login.data.access_token,crypto,recovery:ephemeral,keyAccess};
}
const eventIn=(c,id,eventId)=>c.getRoom(id)?.getLiveTimeline().getEvents().find(e=>e.getId()===eventId);
let phase='initialization';
try{
 const [alice,bob,outsider]=await Promise.all([account('fictionalice'),account('fictionbob'),account('fictionother')]);
 phase='first-device setup and user recovery key';
 const newAccount=await account('fictionrecovery');
 const initial=await device(newAccount,'First device',{signed:false,scoped:true});
 const recoveryClient=d=>makeMatrixUiSession(d.client,d.secure,makeSecurityCenter(d.client),{
  expectedUserId:d.client.getUserId(),authorize:async()=>({allowed:true,userId:d.client.getUserId(),people:[]}),
  recoveryKeyAccess:d.keyAccess,authUpload:async makeRequest=>makeRequest({type:'m.login.password',identifier:{type:'m.id.user',user:newAccount.name},password:newAccount.password})
 });
 const initialUi=recoveryClient(initial);
 assert.equal((await initialUi.recovery.state()).canInitialize,true);
 let savedKey;
 await assert.rejects(initialUi.recovery.initialize(async key=>{assert.ok(key);return false}));
 await until(async()=> (await initialUi.recovery.state()).stage==='setup','recovery setup after cancellation');
 assert.equal((await initial.crypto.getSecretStorageStatus()).defaultKeyId,null);
 assert.equal(await initial.crypto.getKeyBackupInfo(),null);
 await initialUi.recovery.setup(async key=>{savedKey=key;return true});
 assert.ok(savedKey);assert.equal((await initialUi.recovery.state()).stage,'restore');
 const originalIdentity=await initial.crypto.getCrossSigningKeyId(),originalBackup=await initial.crypto.getKeyBackupInfo();
 assert.ok(originalIdentity&&originalBackup.version);
 await assert.rejects(initialUi.recovery.setup(async()=>true));
 const partner=await device(await account('fictionrecoverypartner'),'Recovery test peer');
 const historyRoom=(await partner.secure.createPrivateRoom({members:[initial.client.getUserId()],direct:true})).room_id;
 await until(()=>initial.client.getRoom(historyRoom)?.getMyMembership()==='invite','recovery history invite');
 await initial.client.joinRoom(historyRoom);
 await until(()=>partner.client.getRoom(historyRoom)?.getJoinedMembers().length===2,'recovery history room joined');
 const historic='Historical encrypted test '+randomBytes(8).toString('hex');
 const historicEvent=(await partner.secure.sendText(historyRoom,historic)).event_id;
 await until(async()=>{const event=eventIn(initial.client,historyRoom,historicEvent);return event&&await initial.secure.readText(historyRoom,event)===historic},'history received');
 await until(async()=> (await raw('/_matrix/client/v3/room_keys/version',{token:initial.token})).data.count>0,'historical encrypted backup uploaded',60000);
 const newPhone=await device(newAccount,'Recovery phone',{signed:false,scoped:true});
 const recoveryUi=recoveryClient(newPhone);
 assert.equal((await recoveryUi.recovery.state()).stage,'restore');
 await assert.rejects(recoveryUi.recovery.restore('wrong recovery key'));
 assert.equal((await recoveryUi.status()).signed,false);
 const result=await recoveryUi.recovery.restore(savedKey);savedKey='';
 assert.ok(result.ready&&result.imported>0);
 await until(async()=> (await recoveryUi.status()).ready,'recovered phone ready');
 await until(async()=>{const event=eventIn(newPhone.client,historyRoom,historicEvent);return event&&await newPhone.secure.readText(historyRoom,event)===historic},'historical message decrypted after recovery');
 assert.equal(await newPhone.crypto.getCrossSigningKeyId(),originalIdentity);
 assert.equal((await newPhone.crypto.getKeyBackupInfo()).version,originalBackup.version);
 assert.equal(await newPhone.keyAccess.callbacks.getSecretStorageKey({keys:{}}),null);
 console.log('PASS: first-device setup, explicit recovery-key save, cancelled setup, wrong-key rejection and non-destructive recovery on another device.');
 initialUi.close();recoveryUi.close();
 phase='durable encrypted device session';
 const durableAccount=await account('fictiondurable');
 const durableLogin=(await raw('/_matrix/client/v3/login',{method:'POST',body:{type:'m.login.password',identifier:{type:'m.id.user',user:durableAccount.name},password:durableAccount.password,initial_device_display_name:'Durable test device'}})).data;
 const durableId=durableLogin.user_id,deviceId=durableLogin.device_id;
 let activeLock=false,closeReason,persistent,allowNewStore=true;
 // Real 2.1 rights schema, in a disposable SQLite database, with fictitious
 // authenticated device binding. Only this test maps the pinned HTTPS
 // authorization result to the ephemeral loopback Matrix endpoint.
 const authSql=new DatabaseSync(':memory:');authSql.exec('PRAGMA foreign_keys=ON');
 const migrations=new URL('../migrations/',import.meta.url);
 for(const file of readdirSync(migrations).filter(x=>x.endsWith('.sql')).sort())authSql.exec(readFileSync(new URL(file,migrations),'utf8'));
 for(const file of ['v21-test-seed.sql','v21-test-user-modules.sql'])authSql.exec(readFileSync(new URL('../scripts/'+file,import.meta.url),'utf8'));
 authSql.exec(readFileSync(new URL('./test-authorization-schema.sql',import.meta.url),'utf8'));
 const email='durable@example.test',bindingId='00000000-0000-4000-8000-000000000001';
 authSql.exec("UPDATE test_module_config SET messenger=1; INSERT INTO users(email,role,initials) VALUES('durable@example.test','user','DU'),('partner@example.test','user','PE'); INSERT INTO test_user_module_grants(email,messenger,updated_by) VALUES ('durable@example.test',1,'test'),('partner@example.test',1,'test')");
 authSql.prepare("INSERT INTO test_matrix_identities(email,matrix_user_id,enabled) VALUES(?,?,1),(?,?,1)").run(email,durableId,'partner@example.test',partner.client.getUserId());
 authSql.prepare("INSERT INTO test_matrix_device_bindings(binding_id,email,matrix_device_id,enabled,expires_at) VALUES(?,?,?,1,unixepoch()+3600)").run(bindingId,email,deviceId);
 const authDb={prepare(source){const stmt=authSql.prepare(source);return {bind(...args){return {async all(){return {results:stmt.all(...args)}},async run(){return {meta:{changes:Number(stmt.run(...args).changes)}}}}}}}};
 const grant=async()=>{const result=await readMatrixAuthorization(authDb,{email,bindingId},{homeserver:'https://matrix.test',serverName:'matrix.test'});return result.allowed?{...result,homeserver:base}:result};

 const localPassword='fictional local test passphrase '+randomBytes(8).toString('hex');
 const opts={homeserver:base,issueGrant:async()=>{const verdict=await grant();return verdict.allowed?{...verdict,allowNewStore,accessToken:durableLogin.access_token}:verdict},authorize:grant,
  unlock:async()=>localPassword,authUpload:async makeRequest=>makeRequest({type:'m.login.password',identifier:{type:'m.id.user',user:durableAccount.name},password:durableAccount.password}),
  locks:{async request(name,opts,fn){if(activeLock)return fn(null);activeLock=true;try{return await fn({name})}finally{activeLock=false}}},
  testOnlyLoopback:true,checkInterval:1000,onClosed:reason=>{closeReason=reason}};
 const dbPrefix=await deviceStorePrefix(base,durableId,deviceId);
 try{
  persistent=await openMatrixDeviceSession(opts);
  await persistent.ui.recovery.initialize(async key=>!!key);
  await until(async()=> (await persistent.ui.status()).ready,'durable initial session ready');allowNewStore=false;
  await assert.rejects(openMatrixDeviceSession(opts)); // concurrent tab
  const created=(await persistent.ui.create({members:[partner.client.getUserId()],direct:true})).room_id;
  await until(()=>partner.client.getRoom(created)?.getMyMembership()==='invite','durable test invite');
  await partner.client.joinRoom(created);
  await until(()=>partner.client.getRoom(created)?.getMyMembership()==='join','durable room joined');
  const message='Fictional persistent history '+randomBytes(8).toString('hex');
  await partner.secure.sendText(created,message);
  await until(async()=> (await persistent.ui.messages(created)).some(m=>m.text===message),'durable history decrypted');
  await persistent.lock();assert.equal(closeReason,'locked');assert.equal(activeLock,false);
  assert.ok((await indexedDB.databases()).some(x=>x.name===dbPrefix+'::matrix-sdk-crypto'));
  await assert.rejects(openMatrixDeviceSession({...opts,unlock:async()=>localPassword+' wrong'}));assert.equal(activeLock,false);
  persistent=await openMatrixDeviceSession(opts);
  await until(async()=> (await persistent.ui.messages(created)).some(m=>m.text===message),'same device reopens encrypted history without recovery key');
  // Permission loss closes and stops the running SDK rather than only hiding a button.
  authSql.exec("UPDATE test_user_module_grants SET messenger=0 WHERE email='durable@example.test'");await assert.rejects(persistent.ui.overview());
  await until(()=>closeReason==='access-lost'&&!activeLock,'device session stopped after permission loss');
  await assert.rejects(persistent.ui.messages(created));
  authSql.exec("UPDATE test_user_module_grants SET messenger=1 WHERE email='durable@example.test'");persistent=await openMatrixDeviceSession(opts);
  const oldUi=persistent.ui,loggedOut=await persistent.logout({confirmed:true});
  assert.deepEqual(loggedOut,{remoteRevoked:true,localRemoved:true});
  await assert.rejects(oldUi.overview());assert.equal(activeLock,false);
  assert.ok(!(await indexedDB.databases()).some(x=>x.name.startsWith(dbPrefix)));
  assert.equal((await raw('/_matrix/client/v3/account/whoami',{token:durableLogin.access_token})).status,401);
  console.log('PASS: encrypted SDK IndexedDB, exclusive device session, wrong passphrase refused, history reopened, real PrintPilot module-revocation stop, logout and scoped local deletion.');
  phase='real login broker and remote revocation';
  const brokerAccount=await account('fictionbroker'),adminAccount=await account('fictionadmin',true);
  const passwordLogin=async a=> (await raw('/_matrix/client/v3/login',{method:'POST',body:{type:'m.login.password',identifier:{type:'m.id.user',user:a.name},password:a.password}})).data;
  const source=await passwordLogin(brokerAccount),adminLogin=await passwordLogin(adminAccount);
  assert.ok(source.access_token&&adminLogin.access_token);
  const mint=async()=>{
   const first=await raw('/_matrix/client/v1/login/get_token',{method:'POST',token:source.access_token,body:{}});
   assert.equal(first.status,401);
   const second=await raw('/_matrix/client/v1/login/get_token',{method:'POST',token:source.access_token,body:{auth:{type:'m.login.password',identifier:{type:'m.id.user',user:brokerAccount.name},password:brokerAccount.password,session:first.data.session}}});
   assert.equal(second.status,200);assert.ok(second.data.login_token);return second.data.login_token;
  };
  const brokerEmail='broker@example.test';
  authSql.exec("INSERT INTO users(email,role,initials) VALUES('broker@example.test','user','BR'); INSERT INTO test_user_module_grants(email,messenger,updated_by) VALUES ('broker@example.test',1,'test')");
  authSql.prepare('INSERT INTO test_matrix_identities(email,matrix_user_id,enabled) VALUES(?,?,1)').run(brokerEmail,source.user_id);
  const brokerConfig={homeserver:'https://matrix.test',serverName:'matrix.test',appOrigin:'https://printpilot.test'};
  const matrix=makeMatrixTokenClient({homeserver:base,testOnlyLoopback:true});
  const broker=makeMatrixLoginBroker(authDb,matrix,brokerConfig);
  const ctx={email:brokerEmail},begin=await broker.begin(ctx);assert.equal(begin.allowed,true,'begin');
  const loginToken=await mint();
  const exchange=await broker.exchange(ctx,{state:begin.state,loginToken});assert.equal(exchange.allowed,true,'exchange');
  assert.equal(exchange.grant.userId,source.user_id);
  assert.equal(exchange.grant.allowNewStore,true);
  assert.equal((await broker.exchange(ctx,{state:begin.state,loginToken})).allowed,false);
  const bound={...ctx,bindingId:exchange.bindingId};
  assert.equal((await broker.confirmStore(bound)).allowed,true,'confirm');
  const again=await broker.begin(bound);assert.equal(again.allowed,true,'begin again');
  await assert.rejects(matrix.login(loginToken,exchange.grant.deviceId)); // Synapse also refuses token reuse
  authSql.exec("UPDATE test_user_module_grants SET messenger=0 WHERE email='broker@example.test'");
  assert.equal((await broker.authorize(bound)).allowed,false);
  const admin=makeSynapseRevocationClient({homeserver:base,serverName:'matrix.test',adminToken:adminLogin.access_token,testOnlyLoopback:true});
  assert.deepEqual(await reconcileMatrixRevocations(authDb,admin,brokerConfig),[{email:brokerEmail,status:'revoked'}]);
  assert.ok([401,403].includes((await raw('/_matrix/client/v3/account/whoami',{token:exchange.grant.accessToken})).status));
  assert.ok([401,403].includes((await raw('/_matrix/client/v3/account/whoami',{token:source.access_token})).status));
  assert.equal((await broker.begin(ctx)).allowed,false);
  authSql.exec("UPDATE test_user_module_grants SET messenger=1 WHERE email='broker@example.test'");
  assert.equal((await broker.begin(ctx)).allowed,false);
  assert.equal((await passwordLogin(brokerAccount)).access_token,undefined);
  await assert.rejects(admin.lockAndRevoke(adminLogin.user_id));
  console.log('PASS: real single-use Matrix login token, pinned identity/device, store confirmation, account lock and all device tokens revoked.');
  phase='real managed SSO account provisioning and individual device revocation';
  const managedConfig={...brokerConfig,provider:'oidc-printpilot-test'},service=makeMatrixLifecycle(authDb,admin,managedConfig);
  const managedEmail='managed@example.test',subject='fictional-immutable-subject';
  authSql.exec("INSERT INTO users(email,role,initials) VALUES('managed@example.test','user','MA'); INSERT INTO test_user_module_grants(email,messenger,updated_by) VALUES ('managed@example.test',1,'test')");
  assert.equal((await service.ensureAccount({email:managedEmail,subject})).status,'active');
  const managedRow=authSql.prepare('SELECT * FROM test_matrix_identities WHERE email=?').get(managedEmail);
  const managedId=managedRow.matrix_user_id,managedName=managedId.slice(1,managedId.indexOf(':')),external={provider:managedConfig.provider,subject};
  assert.deepEqual(await admin.listDevices(managedId,external),[]);
  assert.equal((await service.ensureAccount({email:managedEmail,subject:'mismatch'})).status,'denied');
  // Give only this disposable fictional account a password in order to mint
  // a native test login token without a configured external OIDC provider.
  const testPassword=randomBytes(24).toString('hex');
  assert.equal((await raw('/_synapse/admin/v2/users/'+encodeURIComponent(managedId),{method:'PUT',token:adminLogin.access_token,body:{password:testPassword}})).status,200);
  const sourceAccount={name:managedName,password:testPassword},managedSource=await passwordLogin(sourceAccount);
  assert.ok(managedSource.access_token);
  const firstMint=await raw('/_matrix/client/v1/login/get_token',{method:'POST',token:managedSource.access_token,body:{}});
  assert.equal(firstMint.status,401);
  const secondMint=await raw('/_matrix/client/v1/login/get_token',{method:'POST',token:managedSource.access_token,body:{auth:{type:'m.login.password',identifier:{type:'m.id.user',user:managedName},password:testPassword,session:firstMint.data.session}}});
  assert.equal(secondMint.status,200);
  const mb=makeMatrixLoginBroker(authDb,matrix,managedConfig),start=await mb.begin({email:managedEmail});
  assert.equal(start.allowed,true);
  const onRevocation=async bindingId=>{
   const before=await service.devices(managedEmail);assert.equal(before.find(d=>d.bindingId===bindingId)?.storeReady,true);
   assert.equal((await service.revokeDevice(managedEmail,bindingId)).status,'revoked');
   const after=await admin.listDevices(managedId,external);
   assert.ok(after.some(d=>d.deviceId===managedSource.device_id));assert.ok(!after.some(d=>d.deviceId===before.find(d=>d.bindingId===bindingId).deviceId));
   assert.equal((await raw('/_matrix/client/v3/account/whoami',{token:managedSource.access_token})).status,200);
  };
  if(process.env.PP_MATRIX_BROWSER_TEST==='true'){
   phase='real Chromium browser and device revocation';
   const {testBrowser}=await import('./browser-integration.mjs');
   await testBrowser({base,broker:mb,db:authDb,service,config:managedConfig,email:managedEmail,state:start.state,loginToken:secondMint.data.login_token,onRevocation});
  }else{
   const grant=await mb.exchange({email:managedEmail},{state:start.state,loginToken:secondMint.data.login_token});
   assert.equal(grant.allowed,true);
   assert.equal((await mb.confirmStore({email:managedEmail,bindingId:grant.bindingId})).allowed,true);
   await onRevocation(grant.bindingId);
   assert.ok([401,403].includes((await raw('/_matrix/client/v3/account/whoami',{token:grant.grant.accessToken})).status));
  }
  phase='real durable permission change and managed reactivation';
  authSql.exec("UPDATE test_user_module_grants SET messenger=0 WHERE email='managed@example.test'; UPDATE test_user_module_grants SET messenger=1 WHERE email='managed@example.test'");
  assert.equal((await service.ensureAccount({email:managedEmail,subject})).status,'pending');
  assert.equal((await service.reconcile()).accounts.find(a=>a.email===managedEmail)?.status,'revoked');
  assert.equal((await service.reactivate(managedEmail)).status,'active');
  assert.equal((await admin.listDevices(managedId,external)).length,0);
  assert.ok([401,403].includes((await raw('/_matrix/client/v3/account/whoami',{token:managedSource.access_token})).status));
  console.log('PASS: real managed SSO mapping, single-device removal preserves other sessions, durable revocation and explicit reactivation.');


 }finally{try{if(persistent)await persistent.lock()}finally{authSql.close()}}
 phase='verified devices and recovery';
 const a=await device(alice,'Test workstation'),b=await device(bob,'Test phone'),o=await device(outsider,'Unrelated test device',{signed:false});
 phase='private encrypted room';
 const {room_id:id}=await a.secure.createPrivateRoom({members:[b.client.getUserId()],direct:true});
 await until(()=>b.client.getRoom(id)?.getMyMembership()==='invite','invite');
 await b.client.joinRoom(id);
 await until(()=>a.client.getRoom(id)?.getJoinedMembers().length===2&&b.client.getRoom(id)?.getMyMembership()==='join','membership');
 phase='unsigned device';
 const extra=await device(bob,'Unverified replacement phone',{signed:false});
 await until(async()=>{const info=await a.crypto.getUserDeviceInfo([b.client.getUserId()],true);return info.get(b.client.getUserId())?.has(extra.client.getDeviceId())},'unverified device visible');
 await assert.rejects(extra.secure.sendText(id,'Must be blocked'));
 const clear='Fictional test message '+randomBytes(12).toString('hex');
 phase='ciphertext on server';
 const sent=await a.secure.sendText(id,clear);
 const path='/_matrix/client/v3/rooms/'+encodeURIComponent(id)+'/event/'+encodeURIComponent(sent.event_id);
 const wire=await raw(path,{token:a.token});assert.equal(wire.status,200);
 assert.equal(wire.data.type,'m.room.encrypted');assert.ok(wire.data.content.ciphertext);assert.ok(!JSON.stringify(wire.data).includes(clear));
 phase='recipient decryption';
 const received=await until(async()=>{const e=eventIn(b.client,id,sent.event_id);return e&&await b.secure.readText(id,e)===clear},'verified recipient decryption');
 assert.equal(received,true);
 phase='outsider and unsigned device isolation';
 assert.ok([403,404].includes((await raw(path,{token:o.token})).status));
 const unsigned=await until(()=>eventIn(extra.client,id,sent.event_id),'unsigned device ciphertext');
 assert.equal(unsigned.getWireType(),'m.room.encrypted');
 await new Promise(r=>setTimeout(r,1800));
 assert.notEqual(unsigned.getContent()?.body,clear);
 await assert.rejects(extra.secure.sendText(id,'blocked'));
 phase='recovery on replacement phone';
 assert.ok(b.recovery.size>0);
 const restored=await device(bob,'Verified replacement smartphone',{recovery:b.recovery});
 await until(async()=>{const info=await a.crypto.getUserDeviceInfo([b.client.getUserId()],true);return info.get(b.client.getUserId())?.has(restored.client.getDeviceId())},'recovered device visible');
 const recoveredText='Fictional recovered device message '+randomBytes(12).toString('hex');
 const recoveredSent=await a.secure.sendText(id,recoveredText);
 await until(async()=>{const e=eventIn(restored.client,id,recoveredSent.event_id);return e&&await restored.secure.readText(id,e)===recoveredText},'recovered device decryption');
 phase='interactive SAS on a new smartphone';
 const phone=await device(bob,'SAS smartphone',{signed:false});
 const outgoing=makeSasSession(b.client),incoming=makeSasSession(phone.client);
 await until(async()=>{const info=await b.crypto.getUserDeviceInfo([b.client.getUserId()],true);return info.get(b.client.getUserId())?.has(phone.client.getDeviceId())},'SAS device visible');
 try{
  await outgoing.request(phone.client.getDeviceId());
  const invite=await until(async()=> (await incoming.list()).find(r=>r.incoming&&r.deviceId===b.client.getDeviceId()),'incoming SAS request');
  await incoming.select(invite.id);
  assert.equal((await incoming.state()).stage,'accept');await incoming.accept();
  await until(async()=> (await outgoing.state())?.stage==='start','SAS ready');
  await outgoing.start();
  const [left,right]=await Promise.all([until(async()=>{const s=await outgoing.state();return s?.stage==='compare'&&s},'SAS source code'),until(async()=>{const s=await incoming.state();return s?.stage==='compare'&&s},'SAS target code')]);
  assert.ok(left.decimal||left.emoji);
  assert.deepEqual(left.decimal,right.decimal);assert.deepEqual(left.emoji,right.emoji);
  assert.equal((await phone.crypto.getDeviceVerificationStatus(phone.client.getUserId(),phone.client.getDeviceId()))?.signedByOwner,false);
  // Automated test compares two real SDK challenges, then explicitly confirms both.
  await Promise.all([outgoing.confirm(),incoming.confirm()]);
  await until(async()=> (await outgoing.state())?.stage==='verified','SAS source confirmed');
  await until(async()=> (await incoming.state())?.stage==='verified','SAS target confirmed');
  console.log('PASS: real two-device SAS challenges, explicit confirmation and cross-signing.');
 }finally{await Promise.allSettled([outgoing.cancel(),incoming.cancel()])}
 phase='security center and remote device removal';
 const center=makeSecurityCenter(b.client);
 assert.equal((await center.status()).ready,true);
 const target=extra.client.getDeviceId();
 assert.ok((await center.devices()).some(d=>d.id===target&&!d.signed));
 await assert.rejects(center.removeDevice(b.client.getDeviceId(),{confirmed:true}));
 await assert.rejects(center.removeDevice(target));
 const challenge=await raw('/_matrix/client/v3/devices/'+encodeURIComponent(target),{method:'DELETE',token:b.token,body:{}});
 assert.equal(challenge.status,401);
 assert.ok(challenge.data.session);
 assert.deepEqual(await center.removeDevice(target,{confirmed:true,auth:{type:'m.login.password',identifier:{type:'m.id.user',user:bob.name},password:bob.password,session:challenge.data.session}}),{removed:true,id:target});
 assert.equal((await raw('/_matrix/client/v3/account/whoami',{token:extra.token})).status,401);
 extra.client.stopClient();
 console.log('PASS: real device inventory, interactive authentication, remote device removal and revoked token.');
 phase='group chat';
 const colleague=await account('fictioncolleague');
 const g=await device(colleague,'Third employee test device');
 const group=await a.secure.createPrivateRoom({members:[b.client.getUserId(),g.client.getUserId()]});
 await until(()=>g.client.getRoom(group.room_id)?.getMyMembership()==='invite'&&b.client.getRoom(group.room_id)?.getMyMembership()==='invite','group invites');
 await Promise.all([g.client.joinRoom(group.room_id),b.client.joinRoom(group.room_id)]);
 await until(()=>a.client.getRoom(group.room_id)?.getJoinedMembers().length===3,'group membership');
 const groupText='Fictional group test '+randomBytes(12).toString('hex');
 const groupSent=await a.secure.sendText(group.room_id,groupText);
 await until(async()=>{const e=eventIn(g.client,group.room_id,groupSent.event_id);return e&&await g.secure.readText(group.room_id,e)===groupText},'group decryption');
 const groupWire=await raw('/_matrix/client/v3/rooms/'+encodeURIComponent(group.room_id)+'/event/'+encodeURIComponent(groupSent.event_id),{token:a.token});
 assert.equal(groupWire.data.type,'m.room.encrypted');assert.ok(!JSON.stringify(groupWire.data).includes(groupText));
 phase='encrypted chat model';
 const model=makeChatModel(b.client,b.secure,makeSecurityCenter(b.client));
 assert.ok((await model.rooms()).some(r=>r.id===id));
 await until(async()=> (await model.messages(id)).some(m=>m.text===clear),'chat model decrypted history');
 const reply='Fictional model reply '+randomBytes(8).toString('hex');
 const replySent=await model.send(id,reply);
 await until(async()=>{const e=eventIn(a.client,id,replySent.event_id);return e&&await a.secure.readText(id,e)===reply},'chat model send');
 phase='UI session encrypted transport and account binding';
 let moduleAllowed=true;
 const ui=makeMatrixUiSession(b.client,b.secure,makeSecurityCenter(b.client),{
  expectedUserId:b.client.getUserId(),
  authorize:async()=>({allowed:moduleAllowed,userId:b.client.getUserId(),people:[
   {id:a.client.getUserId(),label:'AA'},{id:g.client.getUserId(),label:'CC'}]})
 });
 assert.ok((await ui.overview()).rooms.some(r=>r.id===id&&r.title==='AA'));
 assert.ok((await ui.messages(id)).some(m=>m.text===clear&&m.sender==='AA'));
 const uiText='Fictional browser adapter '+randomBytes(8).toString('hex');
 const uiSent=await ui.send(id,uiText);
 const uiWire=await raw('/_matrix/client/v3/rooms/'+encodeURIComponent(id)+'/event/'+encodeURIComponent(uiSent.event_id),{token:b.token});
 assert.equal(uiWire.data.type,'m.room.encrypted');assert.ok(!JSON.stringify(uiWire.data).includes(uiText));
 await until(async()=>{const e=eventIn(a.client,id,uiSent.event_id);return e&&await a.secure.readText(id,e)===uiText},'UI session delivery');
 moduleAllowed=false;await assert.rejects(ui.overview());await assert.rejects(ui.send(id,'blocked'));ui.close();
 console.log('PASS: UI-session messages, Matrix encryption and delivery, identity-bound directory, disabled module refusal.');
 phase='plaintext downgrade guard';
 const unencrypted=await a.client.createRoom({visibility:'private',preset:'private_chat'});
 await until(()=>a.client.getRoom(unencrypted.room_id),'unencrypted room');
 await assert.rejects(a.secure.sendText(unencrypted.room_id,'Must not be sent'));
 console.log('PASS: actual Matrix E2EE ciphertext, verified recipient decryption, unsigned device and outsider isolation, recovery on additional device, encrypted group, plaintext-room refusal.');
}catch(e){console.error('Matrix isolated integration failed at '+phase+': '+e.name+' '+String(e.message).slice(0,200));process.exitCode=1}
finally{for(const c of clients){try{c.stopClient();await c.clearStores()}catch{}}}
process.exit(process.exitCode||0);
