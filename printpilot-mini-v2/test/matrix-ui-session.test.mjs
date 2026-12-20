import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeMatrixUiSession} from '../matrix/ui-session.mjs';
import {messengerHtml} from '../src/messenger-ui.js';
import {matrixMessengerHtml} from '../matrix/chat-shell.mjs';
const me='@alice:matrix.test',bob='@bob:matrix.test',other='@other:matrix.test';
function fixture(){
 const state={ 'm.room.encryption':{algorithm:'m.megolm.v1.aes-sha2'},'m.room.history_visibility':{history_visibility:'joined'},'m.room.join_rules':{join_rule:'invite'},'m.room.guest_access':{guest_access:'forbidden'},'m.room.create':{'m.federate':false}};
 const events=[{getId:()=> '$one',getWireType:()=> 'm.room.encrypted',getSender:()=>bob,getTs:()=>1000},{getId:()=> '$clear',getWireType:()=> 'm.room.message',getSender:()=>bob,getTs:()=>1001}];
 const calls=[],control={allowed:true,signed:true,people:[{id:bob,label:'AB'}],members:[me,bob],invited:[],policy:true};
 const timeline={getEvents:()=>events,getPaginationToken:()=> 'before'};
 const room={roomId:'!room:matrix.test',getMyMembership:()=> 'join',
  currentState:{getStateEvents:t=>control.policy&&state[t]?{getContent:()=>state[t]}:null},
  getJoinedMembers:()=>control.members.map(userId=>({userId})),getMembersWithMembership:()=>control.invited.map(userId=>({userId})),getUnreadNotificationCount:()=>1,getLiveTimeline:()=>timeline};
 const invite={roomId:'!invite:matrix.test',getMyMembership:()=> 'invite',currentState:{getStateEvents:()=>({getSender:()=>bob})}};
 const client={getUserId:()=>me,getRooms:()=>[room,invite],getRoom:id=>id===room.roomId?room:id===invite.roomId?invite:null,
  joinRoom:async id=>calls.push(['join',id]),leave:async id=>calls.push(['leave',id]),
  paginateEventTimeline:async (t,opts)=>{calls.push(['paginate',opts]);return true},
  sendReadReceipt:async(e,type)=>calls.push(['read',e.getId(),type])};
 const secure={readText:async(id,e)=>e.getId()==='$one'?'Testnachricht':null,sendText:async(id,text)=>calls.push(['send',id,text]),createPrivateRoom:async options=>calls.push(['create',options])};
 const security={status:async()=>({ready:control.signed}),devices:async()=>[]};
 const config={expectedUserId:me,authorize:async()=>({allowed:control.allowed,userId:me,people:control.people})};
 return {control,calls,client,secure,security,config,session:makeMatrixUiSession(client,secure,security,config),room,invite};
}
test('Matrix shell reuses chat layout but never starts legacy or public demo client',()=>{
 const h=matrixMessengerHtml();
 for(const id of ['chatList','history','composer','newChat','matrixSecurity'])assert.match(h,new RegExp('id="'+id+'"'));
 assert.doesNotMatch(h,/<script>|\/api\/v2\/messenger|mockApi|KEINE Ende-zu-Ende/);
 assert.match(messengerHtml(true),/ÖFFENTLICHE DESIGNVORSCHAU/);
});
test('UI session shows only decrypted text, authorized directory labels and explicit invitations',async()=>{
 const x=fixture(),s=x.session,id=x.room.roomId;
 const data=await s.overview();assert.equal(data.rooms[0].title,'AB');assert.equal(data.rooms[0].kind,'direct');
 assert.deepEqual(data.invitations,[{id:x.invite.roomId,from:'AB'}]);
 assert.deepEqual((await s.messages(id)).map(m=>[m.text,m.sender]),[['Testnachricht','AB']]);
 await s.send(id,'Antwort');await s.create({members:[bob],direct:true});
 await s.accept(x.invite.roomId);await s.reject(x.invite.roomId);await s.older(id);assert.equal(await s.hasOlder(id),true);
 await assert.rejects(s.markRead(id,'$clear'));await s.markRead(id,'$one');
 assert.deepEqual(x.calls.map(c=>c[0]),['send','create','join','leave','paginate','read']);assert.equal(x.calls.at(-1)[2],'m.read.private');
});
test('UI session blocks mismatched identity, disabled module, unsigned device, bad directory and disallowed rooms',async()=>{
 const x=fixture(),s=x.session,id=x.room.roomId;
 assert.throws(()=>makeMatrixUiSession(x.client,x.secure,x.security,{...x.config,expectedUserId:other}));
 assert.throws(()=>makeMatrixUiSession(x.client,x.secure,x.security,{expectedUserId:me}));
 x.control.allowed=false;await assert.rejects(s.overview());await assert.rejects(s.send(id,'blocked'));
 x.control.allowed=true;x.control.signed=false;await assert.rejects(s.messages(id));await assert.rejects(s.accept(x.invite.roomId));
 x.control.signed=true;x.control.invited=[other];assert.equal((await s.overview()).rooms.length,0);await assert.rejects(s.send(id,'blocked'));
 x.control.invited=[];x.control.policy=false;await assert.rejects(s.messages(id));x.control.policy=true;
 await assert.rejects(s.create({members:[other],direct:true}));x.control.people=[];await assert.rejects(s.accept(x.invite.roomId));
 x.control.people=[{id:'@external:elsewhere.test',label:'external'}];await assert.rejects(s.overview());
 x.control.people=[{id:bob,label:'AB'}];s.close();await assert.rejects(s.send(id,'blocked'));assert.deepEqual(x.calls,[]);
});

import {mountMatrixMessenger} from '../matrix/chat-view.mjs';
// Minimal DOM contract test (not a browser/layout test).
function fakeDocument(){
 class Node{
  constructor(tag='div'){this.tag=tag;this.children=[];this.value='';this.textContent='';this.hidden=false;this.open=false;this.scrollTop=0;this.scrollHeight=0;this.clientHeight=0;this.attrs={};const classes=new Set();this.classList={add:x=>classes.add(x),remove:x=>classes.delete(x),toggle:(x,v)=>v?classes.add(x):classes.delete(x)}}
  append(...nodes){this.children.push(...nodes)} replaceChildren(...nodes){this.children=nodes}
  setAttribute(k,v){this.attrs[k]=v} close(){this.open=false} showModal(){this.open=true} remove(){} reset(){}
  querySelectorAll(){return []}
 }
 const nodes=Object.fromEntries(['matrixSecurity','chatList','history','composer','messageText','chatHead','newChat','workspace','newDialog','participants','listError','chatSearch','unreadTotal','roomTitle','roomAvatar','roomMembers','chatFoot','chatError','send','newForm','newError','newKind','groupNameLabel','groupName','createChat','closeDialog','cancelDialog','backList','refreshChat'].map(id=>[id,new Node()]));
 return {nodes,body:new Node(),hidden:false,getElementById:id=>nodes[id],createElement:tag=>new Node(tag),querySelectorAll:()=>[],addEventListener(){},removeEventListener(){}};
}
test('matrix chat view renders via session only, sends, clears message content on denied access, stops on close',async()=>{
 const doc=fakeDocument(),n=doc.nodes,rooms=[{id:'room',kind:'direct',title:'AB',members:['Du','AB'],unread:1}];
 let allowed=true,closed=false;const sends=[];
 const session={overview:async()=>{if(!allowed)throw Error('denied');return {rooms,people:[{id:bob,label:'AB'}],invitations:[]}},
 messages:async()=>[{id:'event',sender:'AB',text:'Fictional decrypted message',created_at:new Date(1000).toISOString()}],
 hasOlder:async()=>false,send:async(id,text)=>sends.push([id,text]),close(){closed=true}};
 const view=mountMatrixMessenger(doc,session);
 try{
  await view.ready;assert.equal(n.newChat.disabled,false);
  await n.chatList.children[0].onclick();assert.equal(n.composer.hidden,false);
  assert.match(JSON.stringify(n.history.children),/Fictional decrypted message/);
  n.messageText.value='Test reply';await n.composer.onsubmit({preventDefault(){}});
  assert.deepEqual(sends,[['room','Test reply']]);assert.equal(n.messageText.value,'');
  allowed=false;await view.refresh();assert.equal(n.composer.hidden,true);assert.doesNotMatch(JSON.stringify(n.history.children),/Fictional decrypted message/);
 }finally{view.close()}
 assert.equal(closed,true);
});
