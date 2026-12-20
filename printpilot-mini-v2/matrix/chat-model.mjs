// Device-side model only. Never call the legacy server-side messenger.
export function makeChatModel(client,secure,security){
 const me=client.getUserId();
 async function ready(){if(!(await security.status()).ready)throw Error('Gerät nicht verifiziert')}
 async function rooms(){
  await ready();
  const result=[];
  for(const r of client.getRooms()){
   if(r.getMyMembership()!=='join')continue;
   const state=r.currentState,content=t=>state.getStateEvents(t,'')?.getContent();
   if(content('m.room.encryption')?.algorithm!=='m.megolm.v1.aes-sha2'||content('m.room.history_visibility')?.history_visibility!=='joined'||content('m.room.join_rules')?.join_rule!=='invite'||content('m.room.guest_access')?.guest_access!=='forbidden'||content('m.room.create')?.['m.federate']!==false)continue;
   const members=[...new Set([...r.getJoinedMembers(),...r.getMembersWithMembership('invite')].map(m=>m.userId))];
   result.push({id:r.roomId,members,title:members.filter(id=>id!==me).join(', ')||'Chat',unread:r.getUnreadNotificationCount()||0});
  }
  return result;
 }
 async function messages(id){
  await ready();
  if(!(await rooms()).some(r=>r.id===id))throw Error('Chat nicht verfügbar');
  const r=client.getRoom(id),result=[];
  for(const e of r.getLiveTimeline().getEvents()){
   if(e.getWireType()!=='m.room.encrypted')continue;
   const text=await secure.readText(id,e);
   if(text===null)continue;
   result.push({id:e.getId(),sender:e.getSender(),own:e.getSender()===me,text,created_at:new Date(e.getTs()).toISOString()});
  }
  return result;
 }
 return Object.freeze({rooms,messages,async send(id,text){await ready();return secure.sendText(id,text)},async create(options){await ready();return secure.createPrivateRoom(options)}});
}
