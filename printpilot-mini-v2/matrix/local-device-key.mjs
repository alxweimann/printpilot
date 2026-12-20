// Device-local encryption key derivation and passphrase check. The SDK performs
// the actual IndexedDB crypto. Only salt and verification tag are persisted;
// neither the passphrase nor either derived key is stored.
const ITERATIONS=600000,metaSuffix='::pp-device-meta';
function requestResult(request){return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('Device store unavailable'))})}
function txDone(tx){return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(Error('Device store unavailable'))})}
async function dbOpen(indexedDB,prefix){
 const req=indexedDB.open(prefix+metaSuffix,1);
 req.onupgradeneeded=()=>req.result.createObjectStore('meta');
 return requestResult(req);
}
async function readRecord(db){
 const tx=db.transaction('meta','readonly'),done=txDone(tx);
 const result=await requestResult(tx.objectStore('meta').get('key'));await done;return result;
}
async function addRecord(db,record){
 const tx=db.transaction('meta','readwrite'),done=txDone(tx);
 tx.objectStore('meta').add(record,'key');await done;
}
async function derive(passphrase,salt,prefix){
 const wc=globalThis.crypto,utf8=new TextEncoder(),passwordBytes=utf8.encode(passphrase);
 let bits,source;
 try{
  source=await wc.subtle.importKey('raw',passwordBytes,'PBKDF2',false,['deriveBits']);
  bits=new Uint8Array(await wc.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},source,512));
  const tagKey=await wc.subtle.importKey('raw',bits.subarray(32),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const tag=new Uint8Array(await wc.subtle.sign('HMAC',tagKey,utf8.encode('PrintPilot device unlock v1\n'+prefix)));
  return {storageKey:bits.slice(0,32),tag};
 }finally{passwordBytes.fill(0);bits?.fill(0);source=undefined}
}
const bytes=(v,n)=>v instanceof Uint8Array&&v.length===n;
function same(a,b){if(!bytes(a,32)||!bytes(b,32))return false;let d=0;for(let i=0;i<32;i++)d|=a[i]^b[i];return d===0}
export async function inspectLocalDevice(indexedDB,prefix){
 if(typeof indexedDB?.databases!=='function')throw Error('Isolated device storage unavailable');
 const names=(await indexedDB.databases()).map(x=>x.name);
 const meta=names.includes(prefix+metaSuffix);
 const cryptoDb=names.includes(prefix+'::matrix-sdk-crypto'),sdkMeta=names.includes(prefix+'::matrix-sdk-crypto-meta'),sdk=cryptoDb||sdkMeta;
 // Never generate a new key over an existing store if its verifier is lost.
 if(sdk&&(!meta||!cryptoDb||!sdkMeta))throw Error('Existing device metadata unavailable');
 return {existing:meta,sdkComplete:cryptoDb&&sdkMeta};
}
export async function unlockLocalDevice(indexedDB,prefix,passphrase){
 if(typeof passphrase!=='string'||passphrase.length<16||passphrase.length>1024)throw Error('Device passphrase unavailable');
 const {existing}=await inspectLocalDevice(indexedDB,prefix),db=await dbOpen(indexedDB,prefix);
 let derived;
 try{
  const old=await readRecord(db);
  if(existing&&(!old||old.version!==1||!bytes(old.salt,32)||!bytes(old.tag,32)))throw Error('Device metadata unavailable');
  if(!existing&&old)throw Error('Device metadata changed');
  const salt=old?.salt??globalThis.crypto.getRandomValues(new Uint8Array(32));
  derived=await derive(passphrase,salt,prefix);passphrase=undefined;
  if(old){if(!same(old.tag,derived.tag))throw Error('Device passphrase invalid')}
  else await addRecord(db,{version:1,salt,tag:derived.tag});
  const result=derived.storageKey;derived.storageKey=undefined;return result;
 }finally{derived?.storageKey?.fill(0);derived?.tag?.fill(0);db.close()}
}
