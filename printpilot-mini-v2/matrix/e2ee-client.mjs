// Device-side candidate; not mounted in the PrintPilot Worker. The SDK performs
// all cryptography. No server-side plaintext or fallback to the old pilot.
const enc='m.megolm.v1.aes-sha2',mxid=/^@[a-z0-9._=+\/-]+:[a-z0-9.-]+(?::\d+)?$/i;
const locked=()=>Error('Messenger gesperrt: verschlüsselter und privater Raum bzw. verifiziertes Gerät erforderlich.');
export async function makeEncryptedClient(client, isolationMode,{useIndexedDB=true,cryptoDatabasePrefix,storageKey}={}){
 if(!client||isolationMode?.kind!==1)throw locked();
 if(useIndexedDB&&(typeof cryptoDatabasePrefix!=='string'||!/^pp-matrix-v1-[0-9a-f]{64}$/.test(cryptoDatabasePrefix)||
    !(storageKey instanceof Uint8Array)||storageKey.length!==32))throw locked();
 await client.initRustCrypto(useIndexedDB?{useIndexedDB:true,cryptoDatabasePrefix,storageKey}:{useIndexedDB:false});
 storageKey=undefined;
 const crypto=client.getCrypto();
 if(!crypto||typeof crypto.setDeviceIsolationMode!=='function')throw locked();
 // Only the official SDK's OnlySignedDevicesIsolationMode is passed here.
 crypto.setDeviceIsolationMode(isolationMode);
 if(isolationMode.kind!==1)throw locked();
 const me=client.getUserId(),device=client.getDeviceId();
 async function ownReady(){
  const s=await crypto.getDeviceVerificationStatus(me,device);
  if(!me||!device||!s?.signedByOwner||s.blocked||!await crypto.isCrossSigningReady()||!await crypto.isSecretStorageReady())throw locked();
 }
 async function requireRoom(roomId){
  await ownReady();
  const r=client.getRoom(roomId);
  if(!r||r.getMyMembership()!=='join'||!await crypto.isEncryptionEnabledInRoom(roomId))throw locked();
  const state=r.currentState;
  const content=t=>state.getStateEvents(t,'')?.getContent();
  if(content('m.room.encryption')?.algorithm!==enc||content('m.room.history_visibility')?.history_visibility!=='joined'||
     content('m.room.join_rules')?.join_rule!=='invite'||content('m.room.guest_access')?.guest_access!=='forbidden'||
     content('m.room.create')?.['m.federate']!==false)throw locked();
  return r;
 }
 return Object.freeze({
  async createPrivateRoom({members,direct=false}){
   await ownReady();
   if(!Array.isArray(members)||!members.length||members.length>19||direct&&members.length!==1||new Set(members).size!==members.length||
     members.some(id=>!mxid.test(id)||id===me||id.slice(id.indexOf(':')+1)!==me.slice(me.indexOf(':')+1)))throw Error('Nur eindeutige interne Teilnehmer sind erlaubt.');
   // Room names and membership are Matrix metadata; no plaintext business names
   // or personal chat text are put into unencrypted state events.
   return client.createRoom({visibility:'private',preset:'private_chat',is_direct:direct,invite:members,creation_content:{'m.federate':false},
    initial_state:[
     {type:'m.room.encryption',state_key:'',content:{algorithm:enc}},
     {type:'m.room.history_visibility',state_key:'',content:{history_visibility:'joined'}},
     {type:'m.room.guest_access',state_key:'',content:{guest_access:'forbidden'}},
     {type:'m.room.join_rules',state_key:'',content:{join_rule:'invite'}}
    ]});
  },
  async sendText(roomId,text){
   if(typeof text!=='string'||!text.trim()||text.length>4000||new TextEncoder().encode(text).length>12000)throw Error('Ungültige Nachricht.');
   await requireRoom(roomId);
   // No retry via plaintext API, even when the SDK rejects encryption.
   return client.sendEvent(roomId,'m.room.message',{msgtype:'m.text',body:text.trim()});
  },
  async readText(roomId,event){
   await requireRoom(roomId);
   if(event.getRoomId()!==roomId||event.getWireType()!=='m.room.encrypted'||event.getType()!=='m.room.message'||event.isDecryptionFailure())return null;
   const info=await crypto.getEncryptionInfoForEvent(event);
   if(!info||event.getContent()?.msgtype!=='m.text'||typeof event.getContent()?.body!=='string')return null;
   return event.getContent().body;
  }
 });
}
