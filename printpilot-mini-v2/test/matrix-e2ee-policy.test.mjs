import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeEncryptedClient} from '../matrix/e2ee-client.mjs';
function fake(){
 const state={
  'm.room.encryption':{algorithm:'m.megolm.v1.aes-sha2'},'m.room.history_visibility':{history_visibility:'joined'},'m.room.guest_access':{guest_access:'forbidden'},'m.room.join_rules':{join_rule:'invite'},'m.room.create':{'m.federate':false}
 };
 const control={signed:true,blocked:false,cross:true,storage:true,encrypted:true,joined:true,info:true,mode:null,sent:[],created:[]};
 const crypto={setDeviceIsolationMode:m=>control.mode=m,async isCrossSigningReady(){return control.cross},async isSecretStorageReady(){return control.storage},async getDeviceVerificationStatus(){return {signedByOwner:control.signed,blocked:control.blocked}},async isEncryptionEnabledInRoom(){return control.encrypted},async getEncryptionInfoForEvent(){return control.info?{}:null}};
 const client={async initRustCrypto(o){control.options=o},getCrypto:()=>crypto,getUserId:()=> '@alice:matrix.test',getDeviceId:()=> 'A',getRoom:()=>({getMyMembership:()=>control.joined?'join':'leave',currentState:{getStateEvents:t=>state[t]?{getContent:()=>state[t]}:null}}),async createRoom(o){control.created.push(o);return {room_id:'!x:matrix.test'}},async sendEvent(...args){control.sent.push(args);return {event_id:'$ok'}}};
 return {state,control,client,async start(){return makeEncryptedClient(client,{kind:1},{useIndexedDB:false})}};
}
test('matrix room creation is invite-only, non-federated, encrypted, no past-history sharing',async()=>{
 const x=fake(),c=await x.start();await c.createPrivateRoom({members:['@bob:matrix.test'],direct:true});const room=x.control.created[0];
 assert.equal(room.visibility,'private');assert.equal(room.creation_content['m.federate'],false);assert.equal(room.initial_state.find(s=>s.type==='m.room.encryption').content.algorithm,'m.megolm.v1.aes-sha2');assert.equal(room.initial_state.find(s=>s.type==='m.room.history_visibility').content.history_visibility,'joined');
 for(const members of [[],['@outsider:other.test'],['@alice:matrix.test'],['@bob:matrix.test','@bob:matrix.test']])await assert.rejects(c.createPrivateRoom({members}));
});
test('matrix candidate refuses insecure device, room, membership or storage; no plaintext fallback',async()=>{
 const x=fake(),c=await x.start();
 for(const key of ['signed','cross','storage','encrypted','joined']){x.control[key]=false;await assert.rejects(c.sendText('!x','test'));x.control[key]=true;}
 x.control.blocked=true;await assert.rejects(c.sendText('!x','test'));x.control.blocked=false;
 for(const type of Object.keys(x.state)){const old=x.state[type];delete x.state[type];await assert.rejects(c.sendText('!x','test'));x.state[type]=old;}
 assert.equal(x.control.sent.length,0);
 await c.sendText('!x','Muster');assert.equal(x.control.sent.length,1);assert.equal(x.control.mode.kind,1);
 x.client.sendEvent=async()=>{throw Error('SDK denied')};await assert.rejects(c.sendText('!x','test'));
});
test('matrix candidate never renders cleartext wire events or a failed decryption',async()=>{
 const x=fake(),c=await x.start(),event={getRoomId:()=> '!x',getWireType:()=> 'm.room.encrypted',getType:()=> 'm.room.message',isDecryptionFailure:()=>false,getContent:()=>({msgtype:'m.text',body:'Muster'})};
 assert.equal(await c.readText('!x',event),'Muster');
 assert.equal(await c.readText('!x',{...event,getWireType:()=> 'm.room.message'}),null);
 assert.equal(await c.readText('!x',{...event,isDecryptionFailure:()=>true}),null);
 assert.equal(await c.readText('!x',{...event,getRoomId:()=> '!other'}),null);
 x.control.info=false;assert.equal(await c.readText('!x',event),null);
});
