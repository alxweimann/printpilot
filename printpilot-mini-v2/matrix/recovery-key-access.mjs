// Install these callbacks in createClient BEFORE initializing the SDK. No
// localStorage, IndexedDB, logging or transport of the recovery key itself.
// Temporary byte copies are erased on scope exit; the SDK retains its own
// device crypto keys in its dedicated store.
const algorithm='m.secret_storage.v1.aes-hmac-sha2';
export function makeRecoveryKeyAccess({decode=async text=>(await import('matrix-js-sdk/lib/crypto-api/recovery-key.js')).decodeRecoveryKey(text)}={}){
 let current=null;
 const callbacks=Object.freeze({
  async getSecretStorageKey({keys}){
   const scope=current;if(!scope)return null;
   for(const [id,key] of scope.keys)if(Object.hasOwn(keys,id)&&keys[id]?.algorithm===algorithm)return [id,key.slice()];
   return null;
  },
  cacheSecretStorageKey(id,info,key){
   const scope=current;if(!scope||info?.algorithm!==algorithm||!(key instanceof Uint8Array)||key.length!==32)return;
   scope.keys.get(id)?.fill(0);scope.keys.set(id,key.slice());
  }
 });
 async function run(fn){
  if(current)throw Error('Recovery key operation already active');
  const scope={keys:new Map()};current=scope;
  try{return await fn(async(client,encoded)=>{
   if(current!==scope||typeof encoded!=='string'||encoded.length>128)throw Error('Recovery key unavailable');
   const key=await decode(encoded.trim());
   if(!(key instanceof Uint8Array)||key.length!==32)throw Error('Invalid recovery key');
   try{
    const id=await client.secretStorage.getDefaultKeyId(),entry=await client.secretStorage.getKey(id);
    if(current!==scope||!id||entry?.[0]!==id||entry[1]?.algorithm!==algorithm||!await client.secretStorage.checkKey(key,entry[1])||current!==scope)
     throw Error('Recovery key does not match');
    scope.keys.set(id,key.slice());
   }finally{key.fill(0)}
  })}
  finally{for(const key of scope.keys.values())key.fill(0);scope.keys.clear();if(current===scope)current=null}
 }
 return Object.freeze({callbacks,run});
}
