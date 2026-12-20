// Device-side UI boundary. Caller MUST supply an authenticated PrintPilot access
// check and the corresponding Matrix identity. This module is not a login provider.
import {makeChatModel} from './chat-model.mjs';
import {makeRecovery} from './recovery.mjs';
import {makeSasSession} from './sas-session.mjs';
const denied=()=>Error('Messenger-Zugriff nicht bestätigt.');
const domain=id=>id.slice(id.indexOf(':')+1);
const validId=id=>typeof id==='string'&&/^@[a-z0-9._=+\/-]+:[a-z0-9.-]+(?::\d+)?$/i.test(id);
export function makeMatrixUiSession(client,secure,security,{expectedUserId,authorize,recoveryKeyAccess,authUpload}={}){
 const me=client.getUserId();
 if(!validId(me)||me!==expectedUserId||typeof authorize!=='function')throw denied();
 const model=makeChatModel(client,secure,security);
 let closed=false,recovery,sas;
 const verification=()=>sas??=makeSasSession(client);
 const keys=()=>recovery??=makeRecovery(client,{keyAccess:recoveryKeyAccess,authUpload,guard:access});
 async function access(){
  if(closed)throw denied();
  const a=await authorize();
  if(closed||a?.allowed!==true||a.userId!==me||!Array.isArray(a.people))throw denied();
  const people=new Map();
  for(const p of a.people){
   if(!validId(p?.id)||domain(p.id)!==domain(me)||typeof p.label!=='string'||!p.label.trim()||people.has(p.id))throw denied();
   if(p.id!==me)people.set(p.id,p.label.trim());
  }
  return people;
 }
 async function ready(){
  const people=await access();
  if(!(await security.status()).ready||closed)throw Error('Gerät noch nicht verifiziert.');
  return people;
 }
 function permitted(r,people){
  return r.members.every(id=>id===me||people.has(id));
 }
 function decorate(r,people){
  const others=r.members.filter(id=>id!==me);
  return {...r,kind:others.length===1?'direct':'group',title:others.map(id=>people.get(id)).join(', ')||'Chat',
   members:r.members.map(id=>id===me?'Du':people.get(id))};
 }
 async function room(id,people){
  const r=(await model.rooms()).find(r=>r.id===id&&permitted(r,people));
  if(!r||closed)throw denied();
  return r;
 }
 const invitation=(r,people)=>{
  if(r.getMyMembership()!=='invite')return null;
  const event=r.currentState.getStateEvents('m.room.member',me),from=event?.getSender();
  // Never auto-join. Accept invites only from the authorized internal directory.
  if(!people.has(from))return null;
  return {id:r.roomId,from:people.get(from)};
 };
 return Object.freeze({
  async status(){await access();const state=await security.status();if(closed)throw denied();return state},
  async devices(){await access();const devices=await security.devices();if(closed)throw denied();return devices},
  async overview(){
   const people=await ready(),rooms=await model.rooms();
   if(closed)throw denied();
   return {rooms:rooms.filter(r=>permitted(r,people)).map(r=>decorate(r,people)),
    people:[...people].map(([id,label])=>({id,label})),
    invitations:client.getRooms().map(r=>invitation(r,people)).filter(Boolean)};
  },
  async messages(id){
   const people=await ready();await room(id,people);
   const messages=await model.messages(id);if(closed)throw denied();
   return messages.map(m=>({...m,sender:m.own?'Du':people.get(m.sender)||'Ehemaliges Mitglied'}));
  },
  async send(id,text){const people=await ready();await room(id,people);return model.send(id,text)},
  async create({members,direct=false}={}){
   const people=await ready();
   if(!Array.isArray(members)||members.some(id=>!people.has(id)))throw denied();
   return model.create({members,direct});
  },
  async accept(id){
   const people=await ready(),r=client.getRoom(id);
   if(!r||!invitation(r,people)||closed)throw denied();
   // Joined room still has to pass the complete encrypted room policy before
   // it can appear in the UI or be used for reads/sends. Stripped invite state
   // is insufficient to establish the full policy.
   await client.joinRoom(id);
  },
  async reject(id){
   const people=await ready(),r=client.getRoom(id);
   if(!r||!invitation(r,people)||closed)throw denied();
   await client.leave(id);
  },
  async older(id){
   const people=await ready();await room(id,people);
   return client.paginateEventTimeline(client.getRoom(id).getLiveTimeline(),{backwards:true,limit:30});
  },
  async hasOlder(id){
   const people=await ready();await room(id,people);
   return !!client.getRoom(id).getLiveTimeline().getPaginationToken('b');
  },
  async markRead(id,eventId){
   const people=await ready();await room(id,people);
   const events=client.getRoom(id).getLiveTimeline().getEvents(),event=events.find(e=>e.getId()===eventId);
   if(!event||await secure.readText(id,event)===null||closed)throw denied();
   return client.sendReadReceipt(event,'m.read.private');
  },
  recovery:recoveryKeyAccess?Object.freeze({
   state:async()=>{await access();return keys().state()},
   initialize:async confirm=>{await access();return keys().initialize(async key=>{await access();const ok=await confirm(key);await access();return ok})},
   setup:async confirm=>{await access();return keys().setup(async key=>{await access();const ok=await confirm(key);await access();return ok})},
   restore:async encoded=>{await access();return keys().restore(encoded)}
  }):null,
  verification:Object.freeze({
   list:async()=>{await access();return verification().list()},
   request:async id=>{await access();return verification().request(id)},
   select:async id=>{await access();return verification().select(id)},
   state:async()=>{await access();return verification().state()},
   accept:async()=>{await access();return verification().accept()},
   start:async()=>{await access();return verification().start()},
   confirm:async()=>{await access();return verification().confirm()},
   mismatch:async()=>{await access();return verification().mismatch()},
   cancel:async()=>{if(sas)await sas.cancel()}
  }),
  close(){closed=true;return sas?sas.cancel().catch(()=>{}):Promise.resolve()}
 });
}
