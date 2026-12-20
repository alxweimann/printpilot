// Device-local session lifecycle. An authenticated, server-owned broker must
// issue the Matrix device grant and live access verdict. This is intentionally
// outside of the existing Worker and public preview; no tokens in storage.
import {inspectLocalDevice,unlockLocalDevice} from './local-device-key.mjs';
import {makeEncryptedClient} from './e2ee-client.mjs';
import {makeRecoveryKeyAccess} from './recovery-key-access.mjs';
import {makeSecurityCenter} from './security-center.mjs';
import {makeMatrixUiSession} from './ui-session.mjs';
const denied=()=>Error('Messenger-Sitzung nicht verfügbar.');
const mxid=/^@[a-z0-9._=+\/-]+:[a-z0-9.-]+(?::\d+)?$/i;
const deviceIdOK=id=>typeof id==='string'&&id.length>0&&id.length<=255&&!/[\x00-\x1f\x7f]/.test(id);
function trustedUrl(value,testOnlyLoopback){
 const u=new URL(value);
 if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||
    !(u.protocol==='https:'||testOnlyLoopback===true&&u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.port))throw denied();
 return u.origin;
}
export async function deviceStorePrefix(homeserver,userId,deviceId){
 const hash=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([homeserver,userId,deviceId])));
 return 'pp-matrix-v1-'+Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function acquireDeviceLock(locks,name){
 if(typeof locks?.request!=='function')throw denied();
 let resolve,reject,free;
 const entered=new Promise((res,rej)=>{resolve=res;reject=rej});
 const held=new Promise(res=>{free=res});
 const lifetime=Promise.resolve().then(()=>locks.request(name,{mode:'exclusive',ifAvailable:true},lock=>{
  if(!lock){reject(denied());return}
  resolve(async()=>{free();await lifetime});return held;
 }));
 lifetime.catch(reject);
 return entered;
}
async function defaultSdk(){
 const [{createClient},{OnlySignedDevicesIsolationMode},{MemoryStore},{MemoryCryptoStore}]=await Promise.all([import('matrix-js-sdk'),import('matrix-js-sdk/lib/crypto-api/index.js'),import('matrix-js-sdk/lib/store/memory.js'),import('matrix-js-sdk/lib/crypto/store/memory-crypto-store.js')]);
 return {createClient,isolation:new OnlySignedDevicesIsolationMode(),store:new MemoryStore(),cryptoStore:new MemoryCryptoStore()};
}
const quietLogger={trace(){},debug(){},info(){},warn(){},error(){},getChild(){return quietLogger}};
async function bounded(fn,ms=10000){
 let timer;
 try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(denied()),ms)})])}
 finally{clearTimeout(timer)}
}
function waitForSync(client){
 return new Promise((resolve,reject)=>{
  const finish=err=>{clearTimeout(timer);client.off('sync',check);err?reject(err):resolve()};
  const check=state=>{if(state==='PREPARED'||state==='SYNCING')finish();else if(state==='ERROR'||state==='STOPPED')finish(denied())};
  const timer=setTimeout(()=>finish(denied()),30000);
  client.on('sync',check);check(client.getSyncState());
 });
}
async function deleteStore(indexedDB,prefix){
 // SDK clearStores suppresses some deletion errors. For an explicit logout we
 // report success only if all dedicated database deletions really succeed.
 for(const suffix of ['::matrix-sdk-crypto','::matrix-sdk-crypto-meta','::pp-device-meta']){
  await new Promise((resolve,reject)=>{
   const request=indexedDB.deleteDatabase(prefix+suffix);
   request.onsuccess=()=>resolve();
   request.onerror=()=>reject(denied());
   // Blocked means another context still has a connection. Hold the exclusive
   // lock until the request succeeds or errors; never report deletion early.
  });
 }
}
export async function openMatrixDeviceSession({
 homeserver,issueGrant,authorize,confirmStore,unlock,authUpload,onClosed=()=>{},
 locks=globalThis.navigator?.locks,indexedDB=globalThis.indexedDB,
 lifecycle=globalThis.window,sdkFactory=defaultSdk,waitSync=waitForSync,
 testOnlyLoopback=false,checkInterval=15000
}={}){
 if(!indexedDB||typeof indexedDB.deleteDatabase!=='function'||typeof issueGrant!=='function'||typeof authorize!=='function'||typeof unlock!=='function'||
    !Number.isInteger(checkInterval)||checkInterval<1000)throw denied();
 const base=trustedUrl(homeserver,testOnlyLoopback);
 let grant=await bounded(issueGrant);
 if(grant?.allowed!==true||grant.homeserver!==base||!mxid.test(grant.userId||'')||!deviceIdOK(grant.deviceId)||
    typeof grant.allowNewStore!=='boolean'||typeof grant.accessToken!=='string'||!grant.accessToken||grant.accessToken.length>8192)throw denied();
 const me=grant.userId,device=grant.deviceId,allowNewStore=grant.allowNewStore,prefix=await deviceStorePrefix(base,me,device);
 const release=await acquireDeviceLock(locks,prefix);
 let client,ui,timer,closed=false,closing,checking=false,opening=true,passphrase,storageKey,token=grant.accessToken;
 grant=null;
 const valid=a=>a?.allowed===true&&a.homeserver===base&&a.userId===me&&a.deviceId===device&&Array.isArray(a.people)&&
  a.people.every(p=>mxid.test(p?.id||'')&&p.id.slice(p.id.indexOf(':')+1)===me.slice(me.indexOf(':')+1)&&typeof p.label==='string'&&p.label.trim())&&
  new Set(a.people.map(p=>p.id)).size===a.people.length;
 async function liveAccess(){
  if(closed)throw denied();
  try{const a=await bounded(authorize);if(closed||!valid(a))throw denied();return a}
  catch{if(!closed){if(opening)closed=true;else void close('access-lost').catch(()=>{})}throw denied()}
 }
 function onPageHide(){if(opening){closed=true;return}void close('page-hidden').catch(()=>{})}
 function onSync(state){if(state==='ERROR'||state==='STOPPED')void close('access-lost').catch(()=>{})}
 async function close(reason,remove=false){
  if(closing)return closing;
  closed=true;
  closing=Promise.resolve().then(async()=>{
   clearInterval(timer);lifecycle?.removeEventListener('pagehide',onPageHide);
   // Close UI and cancel in-flight SAS before disconnecting/finally dropping token.
   const cancellation=ui?.close();
   try{onClosed(reason)}catch{}
   // Cancellation may require a network round trip; do not hold plaintext UI or sync open while waiting.
   cancellation?.catch(()=>{});
   let remoteRevoked=false,localRemoved=false,stopped=true;
   if(client){
    try{client.off?.('sync',onSync);client.stopClient();client.http.abort();await client.store?.deleteAllData()}catch{stopped=false}
    if(remove&&stopped){try{await client.logout(false);remoteRevoked=true}catch(e){remoteRevoked=e?.httpStatus===401&&e?.errcode==='M_UNKNOWN_TOKEN'}}
    try{client.setAccessToken(undefined);client.http.abort()}catch{}
   }
   token=undefined;passphrase=undefined;storageKey?.fill(0);storageKey=undefined;
   if(!stopped)throw denied(); // do not release an in-use SDK database
   if(remove){
    const deleting=deleteStore(indexedDB,prefix).then(()=>true,()=>false);
    let deadline;const result=await Promise.race([deleting,new Promise(res=>{deadline=setTimeout(()=>res('pending'),15000)})]);clearTimeout(deadline);
    if(result==='pending'){
     // No false success and no second client while deletion is still queued.
     client=undefined;ui=undefined;void deleting.then(()=>release()).catch(()=>{});
     return {remoteRevoked,localRemoved:false};
    }
    localRemoved=result===true;
   }
   client=undefined;ui=undefined;await release();
   return {remoteRevoked,localRemoved};
  });
  return closing;
 }
 try{
  lifecycle?.addEventListener('pagehide',onPageHide);
  // Fail before invoking the SDK or asking for a local passphrase if access is absent.
  await liveAccess();
  const keyAccess=makeRecoveryKeyAccess(),sdk=await sdkFactory();
  client=sdk.createClient({baseUrl:base,userId:me,deviceId:device,accessToken:token,cryptoCallbacks:keyAccess.callbacks,
   useAuthorizationHeader:true,store:sdk.store,cryptoStore:sdk.cryptoStore,logger:quietLogger});
  token=undefined;
  const who=await client.whoami();
  if(who?.user_id!==me||who?.device_id!==device||who?.is_guest===true)throw denied();
  await liveAccess();
  const local=await inspectLocalDevice(indexedDB,prefix);
  if(!local.sdkComplete&&!allowNewStore)throw denied();
  passphrase=await unlock({userId:me,deviceId:device,existing:local.existing});
  if(typeof passphrase!=='string'||passphrase.length<16||passphrase.length>1024)throw denied();
  await liveAccess();
  storageKey=await unlockLocalDevice(indexedDB,prefix,passphrase);passphrase=undefined;
  await liveAccess();
  const secure=await makeEncryptedClient(client,sdk.isolation,{useIndexedDB:true,cryptoDatabasePrefix:prefix,storageKey});
  storageKey.fill(0);storageKey=undefined;
  await liveAccess();
  await client.startClient({initialSyncLimit:30,disablePresence:true});
  await waitSync(client);await liveAccess();
  if(allowNewStore&&confirmStore){if((await bounded(confirmStore))?.allowed!==true)throw denied();await liveAccess()}
  ui=makeMatrixUiSession(client,secure,makeSecurityCenter(client),{expectedUserId:me,authorize:liveAccess,recoveryKeyAccess:keyAccess,authUpload});
  // The DOM must be cleared immediately upon loss, not merely on the next chat poll.
  opening=false;client.on('sync',onSync);
  timer=setInterval(async()=>{if(checking||closed)return;checking=true;try{await liveAccess()}catch{}finally{checking=false}},checkInterval);
  return Object.freeze({ui,lock:()=>close('locked'),logout:({confirmed=false}={})=>{
   if(confirmed!==true||closed)throw denied();return close('logged-out',true)
  }});
 }catch{await close('failed').catch(()=>{});throw denied()}
}
