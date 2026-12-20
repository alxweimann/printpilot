import test from 'node:test';
import assert from 'node:assert/strict';
import {acquireDeviceLock,deviceStorePrefix,openMatrixDeviceSession} from '../matrix/browser-device-session.mjs';
import {makeEncryptedClient} from '../matrix/e2ee-client.mjs';
import {promptDevicePassphrase} from '../matrix/device-unlock-view.mjs';

const base='https://matrix.test',me='@alice:matrix.test',deviceId='test-device';
function locks(){
 let locked=false;return {get locked(){return locked},async request(name,opts,fn){assert.deepEqual(opts,{mode:'exclusive',ifAvailable:true});if(locked)return fn(null);locked=true;try{return await fn({name})}finally{locked=false}}}
}
test('per-homeserver/user/device store prefixes are stable and isolated; Web Lock rejects a competing tab',async()=>{
 const p=await deviceStorePrefix(base,me,deviceId);
 assert.match(p,/^pp-matrix-v1-[0-9a-f]{64}$/);assert.equal(p,await deviceStorePrefix(base,me,deviceId));
 for(const values of [['https://other.test',me,deviceId],[base,'@bob:matrix.test',deviceId],[base,me,'second']])assert.notEqual(p,await deviceStorePrefix(...values));
 const manager=locks(),release=await acquireDeviceLock(manager,p);
 assert.equal(manager.locked,true);await assert.rejects(acquireDeviceLock(manager,p));await release();assert.equal(manager.locked,false);
 await assert.rejects(acquireDeviceLock(null,p));
});
function fixture(){
 const manager=locks(),calls=[];
 const permit={allowed:true,homeserver:base,userId:me,deviceId,people:[]};
 const client={
  whoami:async()=>({user_id:me,device_id:deviceId}),stopClient(){calls.push('stop')},setAccessToken:v=>calls.push(v===undefined?'drop-token':'set-token'),
  http:{abort:()=>calls.push('abort')},getUserId:()=>me,getDeviceId:()=>deviceId
 };
 const config={homeserver:base,issueGrant:async()=>({...permit,allowNewStore:true,accessToken:'fictional-token'}),authorize:async()=>permit,
  locks:manager,indexedDB:{deleteDatabase(){throw Error('must not delete')},async databases(){return []}},unlock:async()=>{calls.push('unlock');return 'local device passphrase'},
  sdkFactory:async()=>({createClient:()=>{calls.push('create');return client},isolation:{kind:1}}),lifecycle:null};
 return {config,permit,client,manager,calls};
}
test('rejects unauthorized, wrong-host, wrong-device and guest grants before opening local crypto',async()=>{
 for(const patch of [{allowed:false},{homeserver:'https://other.test'},{deviceId:'different'},{people:[{id:'@a:other.test',label:'X'}]}]){
  const x=fixture();x.config.authorize=async()=>({...x.permit,...patch});await assert.rejects(openMatrixDeviceSession(x.config));
  assert.deepEqual(x.calls,[]);assert.equal(x.manager.locked,false);
 }
 for(const who of [{user_id:'@other:matrix.test',device_id:deviceId},{user_id:me,device_id:'wrong'},{user_id:me,device_id:deviceId,is_guest:true}]){
  const x=fixture();x.client.whoami=async()=>who;await assert.rejects(openMatrixDeviceSession(x.config));
  assert.ok(x.calls.includes('drop-token'));assert.ok(!x.calls.includes('unlock'));assert.equal(x.manager.locked,false);
 }
 const existing=fixture();existing.config.issueGrant=async()=>({...existing.permit,allowNewStore:false,accessToken:'fictional-token'});
 await assert.rejects(openMatrixDeviceSession(existing.config));assert.ok(!existing.calls.includes('unlock'));assert.equal(existing.manager.locked,false);
 const x=fixture();x.config.homeserver='http://matrix.test';await assert.rejects(openMatrixDeviceSession(x.config));assert.deepEqual(x.calls,[]);
});
test('SDK persistent crypto cannot open an unencrypted or shared default IndexedDB',async()=>{
 let options;
 const client={initRustCrypto:async o=>{options=o},getCrypto:()=>({setDeviceIsolationMode(){}}),getUserId:()=>me,getDeviceId:()=>deviceId};
 await assert.rejects(makeEncryptedClient(client,{kind:1}));assert.equal(options,undefined);
 const prefix=await deviceStorePrefix(base,me,deviceId),key=new Uint8Array(32).fill(7);
 await makeEncryptedClient(client,{kind:1},{useIndexedDB:true,cryptoDatabasePrefix:prefix,storageKey:key});
 assert.deepEqual(options,{useIndexedDB:true,cryptoDatabasePrefix:prefix,storageKey:key});
});
test('unlock dialog masks passphrase, requires repeated entry on first device and removes fields after use',async()=>{
 class Node{constructor(){this.children=[];this.value='';this.textContent=''}append(...n){this.children.push(...n)}setAttribute(){}showModal(){}close(){}remove(){this.removed=true}}
 const doc={createElement:()=>new Node(),body:new Node()};
 const promise=promptDevicePassphrase(doc,{existing:false,lifecycle:null}),dialog=doc.body.children[0],fields=dialog.children.filter(n=>n.className==='field').map(n=>n.children[0]),submit=dialog.children.find(n=>n.textContent==='Gerät schützen'&&n.type==='button');
 assert.equal(fields.length,2);assert.ok(fields.every(f=>f.type==='password'));
 fields[0].value='long test passphrase';fields[1].value='not matching';submit.onclick();assert.equal(dialog.removed,undefined);
 fields[1].value=fields[0].value;submit.onclick();assert.equal(await promise,'long test passphrase');assert.ok(fields.every(f=>f.value===''));assert.equal(dialog.removed,true);
});
