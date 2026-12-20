import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRecovery} from '../matrix/recovery.mjs';
import {makeRecoveryKeyAccess} from '../matrix/recovery-key-access.mjs';
import {mountSecurityView} from '../matrix/security-view.mjs';
const algorithm='m.secret_storage.v1.aes-hmac-sha2',meta={algorithm},me='@test:local';
const material=new Uint8Array(32).fill(17),encoded='fictional recovery key';
const keyAccess=()=>makeRecoveryKeyAccess({decode:async text=>{if(text===encoded)return material.slice();if(text==='wrong')return new Uint8Array(32).fill(99);throw Error('Invalid test key')}});
test('temporary key access rejects wrong keys, serves only matching key IDs and erases cache after scope',async()=>{
 const access=keyAccess(),client={secretStorage:{getDefaultKeyId:async()=> 'key',getKey:async()=>['key',meta],checkKey:async key=>key.every(x=>x===17)}};
 assert.equal(await access.callbacks.getSecretStorageKey({keys:{key:meta}}),null);
 await assert.rejects(access.run(async unlock=>unlock(client,'wrong')));
 await access.run(async unlock=>{
  await unlock(client,encoded);
  const x=await access.callbacks.getSecretStorageKey({keys:{key:meta}});assert.equal(x[0],'key');assert.deepEqual(x[1],material);x[1].fill(0);
  assert.deepEqual((await access.callbacks.getSecretStorageKey({keys:{key:meta}}))[1],material);
  assert.equal(await access.callbacks.getSecretStorageKey({keys:{other:meta}}),null);
  await assert.rejects(access.run(async()=>{}));
 });
 assert.equal(await access.callbacks.getSecretStorageKey({keys:{key:meta}}),null);
 await access.run(async()=>{access.callbacks.cacheSecretStorageKey('key',meta,material);throw Error('cancel')}).catch(()=>{});
 assert.equal(await access.callbacks.getSecretStorageKey({keys:{key:meta}}),null);
});
function fixture({identity=false,signed=false,storage=false,backup=false,count=1,allowed=true}={}){
 const c={identity,signed,storage,backup,count,allowed,uploads:0,creates:0,restores:0,loads:0};
 const storageStatus=()=>({ready:c.storage,defaultKeyId:c.storage?'key':null,secretStorageKeyValidityMap:Object.fromEntries(['master','self_signing','user_signing'].map(k=>['m.cross_signing.'+k,c.storage]))});
 const crypto={
  getSecretStorageStatus:async()=>storageStatus(),userHasCrossSigningKeys:async()=>c.identity,getKeyBackupInfo:async()=>c.backup?{version:'1'}:null,
  getDeviceVerificationStatus:async()=>({signedByOwner:c.signed}),isCrossSigningReady:async()=>c.signed,isSecretStorageReady:async()=>c.storage,
  async bootstrapCrossSigning({authUploadDeviceSigningKeys}){if(!c.identity){await authUploadDeviceSigningKeys(async()=>{c.uploads++});c.identity=true}c.signed=true},
  createRecoveryKeyFromPassphrase:async()=>({encodedPrivateKey:encoded}),
  async bootstrapSecretStorage(opts){await opts.createSecretStorageKey();c.storage=true;c.backup=opts.setupNewKeyBackup;c.creates++},
  async loadSessionBackupPrivateKeyFromSecretStorage(){c.loads++},isKeyBackupTrusted:async()=>({trusted:true,matchesDecryptionKey:true}),async restoreKeyBackup(){c.restores++;return {total:2,imported:2}}
 };
 const client={http:{authedRequest:async()=>{if(c.backup)return {version:'1'};throw Object.assign(Error('no backup'),{httpStatus:404,errcode:'M_NOT_FOUND'})}},getCrypto:()=>crypto,getUserId:()=>me,getDeviceId:()=> 'A',getDevices:async()=>({devices:Array.from({length:c.count},(_,i)=>({device_id:i===0?'A':'B'}))}),
 secretStorage:{getDefaultKeyId:async()=> 'key',getKey:async()=>['key',meta],checkKey:async key=>key.every(x=>x===17),get:async()=> 'fictional encrypted secret'}};
 const recovery=makeRecovery(client,{keyAccess:keyAccess(),authUpload:async request=>request({type:'m.login.test'}),guard:async()=>{if(!c.allowed)throw Error('denied')}});
 return {c,recovery,crypto};
}
test('first-device setup only with approved authentication and explicitly saved key, cancellation is retryable',async()=>{
 const {c,recovery}=fixture();assert.equal((await recovery.state()).canInitialize,true);
 await assert.rejects(recovery.initialize(async()=>false));assert.equal(c.uploads,1);assert.equal(c.creates,0);
 assert.equal((await recovery.state()).stage,'setup');
 await recovery.setup(async key=>key===encoded);assert.equal(c.creates,1);assert.equal((await recovery.state()).stage,'restore');
 await assert.rejects(recovery.initialize(async()=>true));await assert.rejects(recovery.setup(async()=>true));assert.equal(c.uploads,1);assert.equal(c.creates,1);
});
test('existing identity, other devices, old backup or revoked rights block fresh initialization',async()=>{
 for(const data of [{identity:true},{count:2},{backup:true},{storage:true},{allowed:false}]){
  const {c,recovery}=fixture(data);await assert.rejects(recovery.initialize(async()=>true));assert.equal(c.uploads,0);assert.equal(c.creates,0);
 }
});
test('recovery requires valid key and existing identity, preserves backup, rejects missing secret or untrusted backup',async()=>{
 const {c,recovery}=fixture({identity:true,storage:true,backup:true});
 await assert.rejects(recovery.restore('invalid'));assert.equal(c.signed,false);assert.equal(c.loads,0);
 assert.deepEqual(await recovery.restore(encoded),{ready:true,imported:2,total:2});assert.equal(c.uploads,0);assert.equal(c.creates,0);
 const x=fixture({identity:true,storage:true,backup:true});x.crypto.isKeyBackupTrusted=async()=>({trusted:false});
 await assert.rejects(x.recovery.restore(encoded));assert.equal(x.c.restores,0);
});
test('access revoked while user is saving the key prevents storage creation',async()=>{
 const {c,recovery}=fixture({identity:true,signed:true});
 await assert.rejects(recovery.setup(async()=>{c.allowed=false;return true}));assert.equal(c.creates,0);
});
test('security dialog shows recovery key only during explicit save, requires acknowledgement and clears on close',async()=>{
 class Node{constructor(){this.children=[];this.textContent='';this.open=false;this.value=''}append(...n){this.children.push(...n)}replaceChildren(...n){this.children=n}showModal(){this.open=true}close(){this.open=false}setAttribute(){}}
 const doc={createElement:()=>new Node()},dialog=new Node();let saved=null;
 const session={status:async()=>({ready:false,signed:true}),devices:async()=>[],verification:{state:async()=>null,list:async()=>[],cancel:async()=>{}},recovery:{state:async()=>({stage:'setup'}),setup:async confirm=>{saved=await confirm('test recovery secret')}}};
 const ui=mountSecurityView(doc,dialog,session);
 try{
  await ui.open();
  const operation=dialog.children.find(n=>n.textContent==='Wiederherstellungsschlüssel erstellen').onclick();
  await Promise.resolve();assert.match(JSON.stringify(dialog.children),/test recovery secret/);
  const button=dialog.children.find(n=>n.textContent==='Schlüssel gesichert');assert.equal(button.disabled,true);
  button.onclick();assert.equal(saved,null);
  ui.close();await operation;assert.equal(saved,false);assert.doesNotMatch(JSON.stringify(dialog.children),/test recovery secret/);
 }finally{ui.dispose()}
});
test('security dialog accepts recovery key only in masked input and never retains it after submission',async()=>{
 class Node{constructor(){this.children=[];this.textContent='';this.open=false;this.value=''}append(...n){this.children.push(...n)}replaceChildren(...n){this.children=n}showModal(){this.open=true}close(){this.open=false}setAttribute(){}}
 const doc={createElement:()=>new Node()},dialog=new Node();let received;
 const session={status:async()=>({ready:false,signed:false}),devices:async()=>[],verification:{state:async()=>null,list:async()=>[],cancel:async()=>{}},recovery:{state:async()=>({stage:'restore'}),restore:async key=>{received=key;return {ready:true,imported:1,total:1}}}};
 const ui=mountSecurityView(doc,dialog,session);
 try{
  await ui.open();const operation=dialog.children.find(n=>n.textContent==='Mit Wiederherstellungsschlüssel wiederherstellen').onclick();await Promise.resolve();
  const field=dialog.children.find(n=>n.type==='password');assert.ok(field);field.value='fictional secret';dialog.children.find(n=>n.textContent==='Wiederherstellen').onclick();await operation;
  assert.equal(received,'fictional secret');assert.equal(field.value,'');assert.doesNotMatch(JSON.stringify(dialog.children),/fictional secret/);assert.match(JSON.stringify(dialog.children),/Importierte Nachrichtenschlüssel: 1 von 1/);
 }finally{ui.dispose()}
});
test('network failure must not be interpreted as absence of backup',async()=>{
 const x=fixture(); // state and initialize use a fresh server read
 const crypto=x.crypto;
 let uploads=0;
 const client={getCrypto:()=>crypto,getUserId:()=>me,getDeviceId:()=> 'A',http:{authedRequest:async()=>{throw Error('offline')}},getDevices:async()=>({devices:[{device_id:'A'}]})};
 const r=makeRecovery(client,{keyAccess:keyAccess(),authUpload:async()=>{uploads++}});
 await assert.rejects(r.initialize(async()=>true));assert.equal(uploads,0);
});
