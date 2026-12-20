// Reuses PrintPilot's existing chat HTML/CSS (matrixMessengerHtml). No Worker API,
// no mock chat fallback, no access tokens or recovery keys in browser storage.
export function mountMatrixMessenger(doc,session){
 const $=id=>doc.getElementById(id);
 if(!$('matrixSecurity')||typeof session?.overview!=='function')throw Error('Matrix shell/session required');
 const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 const btn=(label,action,cls='btn')=>{const b=el('button',cls,label);b.type='button';b.onclick=action;return b};
 const history=$('history'),list=$('chatList'),composer=$('composer');
 let rooms=[],people=[],invites=[],messages=[],active=null,filter='all',generation=0,stopped=false,busy=false,polling=false;
 const selected=()=>rooms.find(r=>r.id===active);
 const fail=()=>{
  generation++;active=null;rooms=[];people=[];invites=[];messages=[];
  $('messageText').value='';$('chatHead').hidden=true;composer.hidden=true;$('newChat').disabled=true;
  $('workspace').classList.remove('chat-open');if($('newDialog').open)$('newDialog').close();
  $('participants').replaceChildren();history.replaceChildren(el('p','empty-state','Messenger gesperrt.'));
  list.replaceChildren(el('p','empty-state','Gerät oder Zugriff nicht bestätigt.'));
  $('listError').textContent='Prüfe deine Sitzung und Geräteverifizierung.';
 };
 const label=r=>r.kind==='direct'?'Direktnachricht':r.members.length+' Mitglieder';
 function drawList(){
  const q=$('chatSearch').value.toLowerCase().trim();
  list.replaceChildren();
  for(const invite of invites){
   const item=el('div','participant');item.append(el('span','',invite.from+' · Einladung'),
    btn('Annehmen',()=>invitation(invite.id,true)),btn('Ablehnen',()=>invitation(invite.id,false)));list.append(item);
  }
  for(const r of rooms.filter(r=>(filter==='all'||filter==='unread'&&r.unread>0||r.kind===filter)&&r.title.toLowerCase().includes(q))){
   const b=btn('',()=>open(r.id,true),'chat-room');b.setAttribute('aria-current',String(r.id===active));
   const a=el('span','avatar '+r.kind,r.title.slice(0,2).toUpperCase()),info=el('span','room-info');
   info.append(el('strong','',r.title),el('span','room-meta',label(r)));b.append(a,info);
   if(r.unread)b.append(el('span','unread',String(r.unread)));list.append(b);
  }
  if(!list.children.length)list.append(el('p','empty-state','Keine passenden Chats.'));
  const sum=rooms.reduce((n,r)=>n+Number(r.unread||0),0);$('unreadTotal').textContent=sum?sum+' ungelesen':'';
  doc.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('selected',b.dataset.filter===filter);b.setAttribute('aria-pressed',String(b.dataset.filter===filter))});
 }
 function drawMessages(older,mode){
  const top=history.scrollTop,height=history.scrollHeight,nearEnd=height-top-history.clientHeight<110;
  history.replaceChildren();if(older)history.append(btn('Ältere Nachrichten laden',()=>loadOlder(),'btn older'));
  if(!messages.length)history.append(el('p','empty-state','Keine entschlüsselten Nachrichten verfügbar.'));
  for(const m of messages){
   const node=el('div','message'+(m.own?' own':'')),wrap=el('div','bubble-wrap'),meta=el('div','bubble-meta');
   const time=new Date(m.created_at).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});
   meta.append(el('strong','',m.sender),el('span','',time));wrap.append(meta,el('div','bubble',m.text));node.append(wrap);history.append(node);
  }
  if(mode==='older')history.scrollTop=history.scrollHeight-height+top;
  else if(mode==='bottom'||nearEnd)history.scrollTop=history.scrollHeight;
  else history.scrollTop=top;
 }
 async function updateMessages(id,token,mode='keep'){
  const [items,older]=await Promise.all([session.messages(id),session.hasOlder(id)]);
  if(stopped||token!==generation||id!==active)return;
  messages=items;drawMessages(older,mode);
 }
 async function refresh(){
  if(stopped||busy||polling)return;polling=true;
  const token=generation;
  try{
   const data=await session.overview();
   if(stopped||token!==generation)return;
   rooms=data.rooms;people=data.people;invites=data.invitations;
   $('newChat').disabled=!people.length;$('listError').textContent='';drawList();
   if(active&&!selected()){active=null;messages=[];generation++;composer.hidden=true;$('chatHead').hidden=true;$('messageText').value='';history.replaceChildren(el('p','empty-state','Chat nicht mehr verfügbar.'));$('workspace').classList.remove('chat-open')}
   if(active)await updateMessages(active,generation);
  }catch{if(!stopped&&token===generation)fail()}finally{polling=false}
 }
 async function open(id,mobile){
  if(stopped||busy||!rooms.some(r=>r.id===id))return;
  active=id;messages=[];const token=++generation,r=selected();$('messageText').value='';
  $('roomTitle').textContent=r.title;$('roomAvatar').textContent=r.title.slice(0,2).toUpperCase();
  $('roomMembers').textContent=r.members.join(', ');$('chatHead').hidden=false;composer.hidden=true;
  $('chatFoot').textContent='Matrix · nur verschlüsselte Nachrichten';$('chatError').textContent='';
  if(mobile)$('workspace').classList.add('chat-open');drawList();
  history.replaceChildren(el('p','empty-state','Nachrichten werden geladen …'));
  try{await updateMessages(id,token,'bottom');if(!stopped&&token===generation)composer.hidden=false}
  catch{if(token===generation)fail()}
 }
 async function loadOlder(){
  if(!active||busy||stopped)return;busy=true;const id=active,t=++generation;
  try{await session.older(id);await updateMessages(id,t,'older')}catch{if(t===generation)fail()}finally{busy=false}
 }
 async function invitation(id,accept){
  if(busy||stopped)return;busy=true;++generation;
  try{await (accept?session.accept(id):session.reject(id))}catch{fail()}finally{busy=false;await refresh()}
 }
 composer.onsubmit=async e=>{
  e.preventDefault();if(!active||busy||stopped||composer.hidden)return;
  const id=active,text=$('messageText').value.trim();if(!text)return;
  busy=true;++generation;$('send').disabled=true;$('messageText').disabled=true;
  try{await session.send(id,text);$('messageText').value='';$('chatError').textContent='';}
  catch{fail()}finally{busy=false;$('send').disabled=false;$('messageText').disabled=false;await refresh()}
 };
 function participants(){
  const group=$('newKind').value==='group';$('groupNameLabel').hidden=true;$('groupName').required=false;
  $('participants').replaceChildren();
  for(const p of people){const l=el('label','participant'),i=el('input');i.type=group?'checkbox':'radio';i.name='person';i.value=p.id;l.append(i,el('span','',p.label));$('participants').append(l)}
 }
 $('newChat').onclick=()=>{$('newForm').reset();$('newError').textContent='';participants();$('newDialog').showModal()};
 $('newKind').onchange=participants;
 $('newForm').onsubmit=async e=>{
  e.preventDefault();if(busy||stopped)return;
  const members=[...$('participants').querySelectorAll('input:checked')].map(n=>n.value),direct=$('newKind').value==='direct';
  if(!members.length||members.length>19||direct&&members.length!==1){$('newError').textContent='Bitte Teilnehmer auswählen.';return}
  busy=true;++generation;$('createChat').disabled=true;
  try{await session.create({members,direct});$('newDialog').close()}catch{fail()}finally{busy=false;$('createChat').disabled=false;await refresh()}
 };
 for(const id of ['closeDialog','cancelDialog'])$(id).onclick=()=>{if(!busy)$('newDialog').close()};
 $('chatSearch').oninput=drawList;doc.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;drawList()});
 $('backList').onclick=()=>{$('workspace').classList.remove('chat-open')};$('refreshChat').onclick=refresh;
 // Explicit read action: do not mark unseen or undecryptable events as read.
 const read=btn('Gelesen',async()=>{if(!active||!messages.length||doc.hidden||busy||stopped)return;const id=active;try{await session.markRead(id,messages.at(-1).id);await refresh()}catch{fail()}});
 $('chatHead').append(read);
 const dialog=el('dialog');dialog.setAttribute('aria-label','Geräte und Sicherheit');doc.body.append(dialog);
 $('matrixSecurity').onclick=async()=>{
  dialog.replaceChildren(el('h2','','Geräte & Sicherheit'),el('p','','Gerätestatus wird geprüft …'),btn('Schließen',()=>dialog.close()));dialog.showModal();
  try{
   const [status,devices]=await Promise.all([session.status(),session.devices()]);
   if(stopped||!dialog.open)return;
   dialog.replaceChildren(el('h2','','Geräte & Sicherheit'),el('p','',status.ready?'Gerät verifiziert und Schlüsselspeicher eingerichtet.':'Gerät noch nicht vollständig eingerichtet.'));
   for(const d of devices)dialog.append(el('p','participant',d.name+(d.current?' · Dieses Gerät':'')+(d.signed?' · Verifiziert':' · Nicht verifiziert')));
   dialog.append(btn('Schließen',()=>dialog.close()));
  }catch{dialog.replaceChildren(el('p','','Zugriff nicht bestätigt.'),btn('Schließen',()=>dialog.close()));fail()}
 };
 const timer=setInterval(()=>{if(!doc.hidden)refresh()},2000);
 const onVisible=()=>{if(!doc.hidden)refresh()};doc.addEventListener('visibilitychange',onVisible);
 fail();const ready=refresh();
 return Object.freeze({ready,refresh,close(){stopped=true;clearInterval(timer);doc.removeEventListener('visibilitychange',onVisible);session.close();dialog.close();dialog.remove();fail();$('matrixSecurity').disabled=true}});
}
