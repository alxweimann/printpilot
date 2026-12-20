// Recovery key display and confirmation belong to the local UI, never the Worker.
export function makeRecovery(client){
 const crypto=client.getCrypto();
 if(!crypto)throw Error('Matrix crypto unavailable');
 let busy=false;
 async function exclusive(fn){if(busy)throw Error('Recovery operation in progress');busy=true;try{return await fn()}finally{busy=false}}
 return Object.freeze({
  async setup(confirmSaved){
   return exclusive(async()=>{
    if(typeof confirmSaved!=='function')throw Error('Recovery key confirmation required');
    if(!await crypto.isCrossSigningReady())throw Error('Cross-signing required');
    const status=await crypto.getSecretStorageStatus();
    if(status.ready||status.defaultKeyId)throw Error('Existing recovery storage must not be overwritten');
    await crypto.bootstrapSecretStorage({createSecretStorageKey:async()=>{
     const key=await crypto.createRecoveryKeyFromPassphrase();
     if(!key.encodedPrivateKey||await confirmSaved(key.encodedPrivateKey)!==true)throw Error('Recovery key not confirmed');
     return key;
    },setupNewKeyBackup:!(await crypto.getKeyBackupInfo())});
    if(!await crypto.isSecretStorageReady())throw Error('Recovery setup incomplete');
    return {ready:true};
   });
  },
  async restore(){
   return exclusive(async()=>{
    // SDK requests the recovery key through local cryptoCallbacks.
    await crypto.loadSessionBackupPrivateKeyFromSecretStorage();
    return crypto.restoreKeyBackup();
   });
  }
 });
}
