// Device-local key setup and restoration. The SDK performs all cryptography.
// Never offer a reset path: loss of a recovery key is not permission to replace
// the account identity, its storage key or the encrypted message backup.
const CROSS_SECRETS=['m.cross_signing.master','m.cross_signing.self_signing','m.cross_signing.user_signing'];
const BACKUP='m.megolm_backup.v1';
export function makeRecovery(client,{keyAccess,authUpload,guard=async()=>{}}={}){
 const crypto=client.getCrypto(),me=client.getUserId(),own=client.getDeviceId();
 if(!crypto||!me||!own||typeof keyAccess?.run!=='function')throw Error('Matrix recovery unavailable');
 let busy=false;
 async function exclusive(fn){if(busy)throw Error('Recovery operation in progress');busy=true;try{return await fn()}finally{busy=false}}
 async function trusted(){
  const v=await crypto.getDeviceVerificationStatus(me,own);
  return v?.signedByOwner===true&&!v.blocked&&await crypto.isCrossSigningReady();
 }
 async function currentBackup(){
  // SDK getKeyBackupInfo is cached and maps some errors to null; distinguish
  // a definitive server-side absence from a network error before creation.
  try{
   const backup=await client.http.authedRequest('GET','/room_keys/version',undefined,undefined,{prefix:'/_matrix/client/v3'});
   if(typeof backup?.version!=='string'||!backup.version)throw Error('Backup status unavailable');
   return backup;
  }catch(e){if(e.httpStatus===404&&e.errcode==='M_NOT_FOUND')return null;throw e}
 }
 async function state(){
  await guard();
  const storage=await crypto.getSecretStorageStatus(),hasIdentity=await crypto.userHasCrossSigningKeys(me,true),backup=await currentBackup(),signed=await trusted();
  if(storage.defaultKeyId){
   const complete=storage.ready&&CROSS_SECRETS.every(s=>storage.secretStorageKeyValidityMap?.[s]===true);
   return {stage:complete&&hasIdentity&&backup?'restore':'incomplete',initialized:signed,canInitialize:false};
  }
  if(backup||storage.ready)return {stage:'incomplete',initialized:signed,canInitialize:false};
  if(signed&&hasIdentity)return {stage:'setup',initialized:true,canInitialize:false};
  if(hasIdentity)return {stage:'verify',initialized:false,canInitialize:false};
  const devices=(await client.getDevices()).devices;
  const first=Array.isArray(devices)&&devices.length===1&&devices[0].device_id===own;
  return {stage:'initialize',initialized:false,canInitialize:first&&typeof authUpload==='function'};
 }
 async function createStorage(confirmSaved){
  if(typeof confirmSaved!=='function'||(await state()).stage!=='setup')throw Error('Recovery setup unavailable');
  await keyAccess.run(async()=>{
   await crypto.bootstrapSecretStorage({createSecretStorageKey:async()=>{
    const key=await crypto.createRecoveryKeyFromPassphrase();
    if(!key.encodedPrivateKey||await confirmSaved(key.encodedPrivateKey)!==true)throw Error('Recovery key not confirmed');
    // Recheck state before SDK creates anything; never overwrite existing storage.
    if((await state()).stage!=='setup')throw Error('Recovery state changed');
    return key;
   },setupNewKeyBackup:true});
  });
  await guard();
  if(!await crypto.isSecretStorageReady()||!await currentBackup())throw Error('Recovery setup incomplete');
  return {ready:true};
 }
 return Object.freeze({
  state,
  async initialize(confirmSaved){return exclusive(async()=>{
   const before=await state();
   if(before.stage!=='initialize'||!before.canInitialize)throw Error('First-device initialization unavailable');
   await crypto.bootstrapCrossSigning({authUploadDeviceSigningKeys:async makeRequest=>{
    const current=await state();
    if(current.stage!=='initialize'||!current.canInitialize)throw Error('Existing identity must not be replaced');
    return authUpload(async auth=>{const fresh=await state();if(fresh.stage!=='initialize'||!fresh.canInitialize)throw Error('Existing identity must not be replaced');return makeRequest(auth)});
   }});
   // Cross-signing is now initialized. Cancellation at the next step leaves
   // key storage unset rather than exposing or silently replacing a key.
   await guard();
   return createStorage(confirmSaved);
  })},
  async setup(confirmSaved){return exclusive(()=>createStorage(confirmSaved))},
  async restore(encoded){return exclusive(async()=>{
   if((await state()).stage!=='restore')throw Error('Recovery unavailable');
   return keyAccess.run(async unlock=>{
    await unlock(client,encoded);encoded='';
    await guard();
    // Require all secrets to actually decrypt before allowing the SDK to
    // bootstrap the already published identity. Block ANY identity upload.
    for(const name of [...CROSS_SECRETS,BACKUP]){
     if(!await client.secretStorage.get(name))throw Error('Recovery data incomplete');
    }
    await guard();
    if(!await crypto.userHasCrossSigningKeys(me,true))throw Error('Recovery identity unavailable');
    await crypto.bootstrapCrossSigning({authUploadDeviceSigningKeys:async()=>{throw Error('Identity reset denied')}});
    await guard();
    // The Rust SDK uploads our signature before the sync/device list has
    // necessarily observed it. Wait for actual trust, never set it ourselves.
    const deadline=Date.now()+15000;
    while(!await trusted()){
     await guard();if(Date.now()>=deadline)throw Error('Device not verified');
     await new Promise(resolve=>setTimeout(resolve,200));
    }
    await crypto.loadSessionBackupPrivateKeyFromSecretStorage();
    const backup=await currentBackup(),trust=backup&&await crypto.isKeyBackupTrusted(backup);
    if(!trust?.trusted||!trust.matchesDecryptionKey)throw Error('Backup not trusted');
    const result=await crypto.restoreKeyBackup();
    await guard();
    return {ready:await crypto.isSecretStorageReady(),imported:result.imported,total:result.total};
   });
  })}
 });
}
