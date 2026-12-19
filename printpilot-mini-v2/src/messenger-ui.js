import {materialHtml} from './material-ui.js';
export function messengerHtml(demo=false){
 const css=materialHtml(false).split('<style>')[1].split('</style>')[0];
 return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Messenger · PrintPilot Mini 2.1</title><style>${css}
 main{max-width:1700px}.chat-workspace{display:grid;grid-template-columns: minmax(250px,320px) minmax(0,1fr);height:clamp(520px,calc(100dvh - 220px),880px);min-height:0;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:linear-gradient(145deg,#222832,#151e2a);box-shadow:0 12px 40px #0003}.chat-list-panel{min-width:0;display:flex;flex-direction:column;border-right:1px solid var(--line);background:#101a28aa}.chat-list-head{padding:16px 14px 12px;display:grid;gap:12px}.chat-list-head h2{display:flex;align-items:center;justify-content:space-between}.chat-list-head input{width:100%}.chat-tabs{display:flex;gap:5px;flex-wrap:wrap}.chat-tabs button{min-height:30px;font-size:11px;padding:5px 9px;border-radius:20px}.chat-tabs button.selected{background:#abd6f0;color:#122535;border-color:#cfe8f9}.chat-list{overflow:auto;min-height:0;flex:1;padding:0 8px 8px}.chat-room{display:flex;width:100%;background:transparent;color:inherit;text-align:left;border:1px solid transparent;border-radius:10px;padding:11px 9px;gap:11px;align-items:center;min-height:72px;margin:3px 0}.chat-room:hover{background:#ffffff08}.chat-room[aria-current="true"]{background:linear-gradient(125deg,#29435b,#25354a);border-color:#a6d9fc24}.avatar{flex:0 0 42px;height:42px;width:42px;border-radius:13px;font-size:13px;font-weight:800;display:grid;place-items:center;letter-spacing:-.3px;background:#b9daf6;color:#233c52;box-shadow:inset 0 1px 0 #ffffff66}.avatar.direct{border-radius:50%;background:#cfc4f2;color:#39305e}.avatar.group{background:#b6e4ce;color:#214b3f}.room-info{min-width:0;flex:1}.room-info strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px}.room-meta{display:block;color:#a8b8c8;font-size:11px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.unread{background:#b6e4ce;color:#1b4236;border-radius:20px;font-size:11px;padding:3px 7px;min-width:22px;text-align:center;font-weight:800}.chat-panel{display:flex;flex-direction:column;min-width:0;min-height:0;background:radial-gradient(ellipse at 70% 0,#22354844,transparent 58%),#16212e99}.chat-head{display:flex;gap:12px;align-items:center;padding:15px 20px;border-bottom:1px solid var(--line);min-height:76px;background:#1a293aaa}.chat-head>div{min-width:0;flex:1}.chat-head h2{overflow-wrap:anywhere}.chat-head .sub{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.chat-head .avatar{flex:none}.mobile-back{display:none}.chat-history{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:22px clamp(13px,3vw,34px);display:flex;flex-direction:column;gap:16px}.chat-history .empty-state{margin:auto}.message{display:flex;align-items:flex-end;gap:9px;max-width:min(86%,680px);align-self:flex-start;min-width:0}.message.own{align-self:flex-end;flex-direction:row-reverse}.message .avatar{height:30px;width:30px;flex-basis:30px;font-size:10px;border-radius:50%;background:#cec5f0;color:#392d55}.message.own .avatar{display:none}.bubble-wrap{min-width:0}.bubble-meta{display:flex;gap:9px;align-items:center;color:#a8b8c8;font-size:11px;padding:0 3px 5px}.bubble-meta strong{color:#d7e3ed}.message.own .bubble-meta{justify-content:flex-end}.bubble{background:#2b3c4d;border:1px solid #ffffff0f;color:#eef6fa;border-radius:14px 14px 14px 4px;padding:12px 14px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 3px 12px #0001}.message.own .bubble{background:linear-gradient(125deg,#b8dbf4,#a6cde8);color:#182f44;border-radius:14px 14px 4px 14px;border-color:#cce9fa}.day-marker{align-self:center;color:#b1bfcc;font-size:11px;background:#192838;border:1px solid #ffffff0e;border-radius:20px;padding:4px 12px}.composer{padding:13px 17px;border-top:1px solid var(--line);background:#182635;display:flex;align-items:flex-end;gap:10px}.composer textarea{resize:vertical;min-height:45px;max-height:140px;flex:1;width:100%;line-height:1.4;padding:12px}.composer button{min-height:45px}.composer[hidden],.chat-head[hidden],.chat-history[hidden]{display:none}.chat-foot{margin:0 17px 9px;font-size:11px;color:#a7bac9}.chat-error{padding:0 18px;font-size:12px;color:var(--rose);margin:0}.chat-status{font-size:11px;color:#a7bac9}.older{align-self:center;font-size:12px}.participant{display:flex;align-items:center;gap:10px;margin:7px 0;padding:10px 12px;background:#101a28;border:1px solid var(--line);border-radius:8px}.participant input{flex:none;width:20px;height:20px;min-height:20px;padding:0;accent-color:#b6e4ce}.field[hidden]{display:none}.participant-list{max-height:250px;overflow:auto}.chat-warning{display:flex;align-items:center;gap:10px}.chat-warning strong{color:#f7d3b5}
 @media(max-width:900px){.chat-workspace{grid-template-columns:250px minmax(0,1fr)}.chat-room{gap:8px;padding:9px 6px}.chat-room .avatar{height:36px;width:36px;flex-basis:36px}.chat-head{padding:12px}}
 @media(max-width:760px){.chat-workspace{display:block;height:calc(100dvh - 240px);min-height:420px}.chat-list-panel,.chat-panel{height:100%;border:0}.chat-workspace:not(.chat-open) .chat-panel{display:none}.chat-workspace.chat-open .chat-list-panel{display:none}.mobile-back{display:inline-flex}.chat-history{padding:15px 12px}.message{max-width:93%}.message .avatar{height:26px;width:26px;flex-basis:26px}.chat-head .avatar{height:35px;width:35px}.composer{padding:10px 8px;gap:7px}.composer button{padding:9px}.chat-head .sub{max-width:52vw}.chat-head h2{font-size:16px}.chat-foot{margin:0 10px 6px}.topbar{margin-bottom:10px}.banner{margin-bottom:12px}}
 </style></head><body><div class="layout"><aside class="sidebar"><div class="brand">PRINTPILOT<small>MINI 2.1</small></div><a class="nav" href="/preview-21">▦ &nbsp; Produktionsplan</a><a class="nav" href="/materials">▣ &nbsp; Materiallager</a><a class="nav" href="/purchases">▤ &nbsp; Bestellwesen</a><a class="nav active" href="/messenger" aria-current="page">◉ &nbsp; Messenger</a></aside><main>
 <header class="topbar"><div><a class="back sub" href="/preview-21">‹ Produktionsplanung</a><h1>Messenger</h1><p class="sub">Team, Direktnachrichten und Gruppen</p></div><button id="newChat" class="btn primary" disabled>＋ Neuer Chat</button></header>
 <div class="banner chat-warning"><span>${demo?'ÖFFENTLICHE DESIGNVORSCHAU · Nur erfundene Nachrichten. Änderungen bleiben auf dieser geöffneten Seite. Keine echte Kommunikation.':'ISOLIERTER TEST-PILOT · Verschlüsselte Speicherung auf dem Server, KEINE Ende-zu-Ende-Verschlüsselung. Nur erfundene Testnachrichten verwenden.'}</span></div>
 <div class="chat-workspace" id="workspace">
  <section class="chat-list-panel" aria-label="Gespräche"><div class="chat-list-head"><h2>Chats <span id="unreadTotal" class="chat-status"></span></h2><input id="chatSearch" type="search" placeholder="Chats suchen" aria-label="Chats suchen"><div class="chat-tabs" role="group" aria-label="Chattyp"><button class="btn selected" data-filter="all">Alle</button><button class="btn" data-filter="direct">Direkt</button><button class="btn" data-filter="group">Gruppen</button><button class="btn" data-filter="unread">Ungelesen</button></div></div><div class="chat-list" id="chatList"><p class="empty-state">Chats werden geladen …</p></div></section>
  <section class="chat-panel" aria-label="Nachrichten"><div class="chat-head" id="chatHead" hidden><button class="btn mobile-back" id="backList" aria-label="Zurück zu Chats">‹</button><span class="avatar" id="roomAvatar" aria-hidden="true"></span><div><h2 id="roomTitle"></h2><p class="sub" id="roomMembers"></p></div><button id="refreshChat" class="btn" aria-label="Chat aktualisieren">↻</button></div><div class="chat-history" id="history" role="log" aria-live="polite"><p class="empty-state">Wähle einen Chat aus.</p></div><p class="chat-error" id="chatError" role="status"></p><form class="composer" id="composer" hidden><textarea id="messageText" rows="1" maxlength="4000" placeholder="Nachricht schreiben …" aria-label="Nachricht schreiben" required></textarea><button type="submit" class="btn primary" id="send">Senden ↑</button></form><p class="chat-foot" id="chatFoot"></p></section>
 </div><p class="result" id="listError" role="status"></p>
 </main></div>
 <dialog id="newDialog" aria-labelledby="dialogTitle"><div class="dialog-head"><h2 id="dialogTitle">Neuer Chat</h2><button class="btn close" id="closeDialog" aria-label="Schließen">×</button></div><form id="newForm"><div class="form-grid"><label class="field wide">Chattyp<select id="newKind"><option value="direct">Direktnachricht</option><option value="group">Gruppe</option></select></label><label class="field wide" id="groupNameLabel" hidden>Gruppenname<input id="groupName" maxlength="80" placeholder="z. B. Weiterverarbeitung"></label><div class="wide"><strong>Teilnehmer</strong><div id="participants" class="participant-list"></div></div></div><p class="error" id="newError" role="alert"></p><div class="footer"><button type="button" class="btn" id="cancelDialog">Abbrechen</button><button type="submit" class="btn primary" id="createChat">Chat erstellen</button></div></form></dialog>
 <script>const DEMO=${demo};${messengerClient}</script></body></html>`;
}
const messengerClient=String.raw`(function(){
 const P='/api/v2/messenger',$=id=>document.getElementById(id),el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 const btn=(label,action,cls='btn')=>{const b=el('button',cls,label);b.type='button';b.onclick=action;return b};
 const demoNow=Date.now(),stamp=mins=>new Date(demoNow-mins*60000).toISOString();
 const mock={me:'DEMO',people:['AB','LS','MK','TN'],rooms:[{id:'team',kind:'team',title:'Team · Druckerei',members:['DEMO','AB','LS','MK','TN'],unread:2,last_at:stamp(3)},{id:'dm-ab',kind:'direct',title:'AB',members:['DEMO','AB'],unread:1,last_at:stamp(14)},{id:'grp-fin',kind:'group',title:'Weiterverarbeitung',members:['DEMO','LS','MK'],unread:0,last_at:stamp(28)},{id:'grp-mat',kind:'group',title:'Material & Einkauf',members:['DEMO','TN','AB'],unread:1,last_at:stamp(42)}]};
 let sequence=10;
 const history=new Map([['team',[{seq:1,sender:'LS',text:'Guten Morgen zusammen! Die Musteraufträge für heute sind vorbereitet.',created_at:stamp(65),own:false},{seq:2,sender:'DEMO',text:'Super, danke! Bitte die Falzmuster vor dem Start prüfen.',created_at:stamp(49),own:true},{seq:3,sender:'MK',text:'Die erste Musterbroschüre ist fertig. Ich bringe sie gleich zur Weiterverarbeitung.',created_at:stamp(15),own:false},{seq:4,sender:'AB',text:'Ich habe gerade den Produktionsplan aktualisiert. Der nächste Musterauftrag ist freigegeben.',created_at:stamp(3),own:false}]],['dm-ab',[{seq:5,sender:'AB',text:'Kannst du beim Musterauftrag kurz die Freigabe prüfen?',created_at:stamp(14),own:false}]],['grp-fin',[{seq:6,sender:'LS',text:'Die Musterstapel sind geschnitten und bereit zum Falzen.',created_at:stamp(28),own:false}]],['grp-mat',[{seq:7,sender:'TN',text:'Beim Musterlaminat ist der Mindestbestand erreicht. Ich habe Material angefordert.',created_at:stamp(42),own:false}]]]);
 let state={me:'',people:[],rooms:[]},active=null,messages=[],older=false,filter='all',loading=false,sending=false,creating=false,loadToken=0,polling=false,pending=null,drafts=new Map();
 const room=()=>state.rooms.find(r=>r.id===active);
 const short=r=>r.kind==='team'?'T':r.kind==='group'?r.title.split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()||'').join(''):r.title.slice(0,4);
 const label=r=>r.kind==='team'?'Teamchat':r.kind==='direct'?'Direktnachricht':r.members.length+' Mitglieder';
 function date(s){const d=new Date(String(s).replace(' ','T').replace(/(?<!Z)$/,'Z'));return Number.isNaN(d.getTime())?null:d}
 const time=s=>{const d=date(s);return d?new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Berlin'}).format(d):''};
 const day=s=>{const d=date(s);return d?new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeZone:'Europe/Berlin'}).format(d):''};
 function clone(x){return structuredClone(x)}
 async function mockApi(path,method,p){
  const u=new URL(path,'https://demo.invalid'),rest=u.pathname.slice(P.length).split('/'),id=rest[2],action=rest[3];
  if(path===P)return clone(mock);
  if(u.pathname===P+'/rooms'&&method==='POST'){
   const participants=[mock.me,...p.members];if(!p.members.length||p.members.some(m=>!mock.people.includes(m))||p.kind==='direct'&&p.members.length!==1||p.kind==='group'&&!p.title.trim())throw Error('Teilnehmer und ggf. Gruppenname erforderlich');
   if(p.kind==='direct'){const existing=mock.rooms.find(r=>r.kind==='direct'&&r.title===p.members[0]);if(existing)return {id:existing.id}}
   const r={id:crypto.randomUUID(),kind:p.kind,title:p.kind==='direct'?p.members[0]:p.title.trim(),members:participants,unread:0,last_at:new Date().toISOString()};mock.rooms.unshift(r);history.set(r.id,[]);return {id:r.id};
  }
  const r=mock.rooms.find(x=>x.id===id);if(!r)throw Error('Gespräch nicht gefunden');const items=history.get(id)||[];
  if(action==='messages'&&method==='GET'){
   const before=u.searchParams.get('before'),after=u.searchParams.get('after'),selected=after!==null?items.filter(m=>m.seq>Number(after)):before!==null?items.filter(m=>m.seq<Number(before)):items;
   return clone({messages:after!==null?selected.slice(0,50):selected.slice(-50),hasMore:selected.length>50});
  }
  if(action==='messages'&&method==='POST'){
   const text=String(p.text||'').trim();if(!text||text.length>4000)throw Error('Nachricht ungültig');
   const prior=items.find(m=>m.client_id===p.client_id);if(prior)return {message:clone(prior)};
   const m={seq:++sequence,client_id:p.client_id,sender:mock.me,own:true,created_at:new Date().toISOString(),text};items.push(m);r.last_at=m.created_at;return {message:clone(m)};
  }
  if(action==='read'&&method==='POST'){r.unread=0;return {last_seq:p.seq}}
  throw Error('Nicht gefunden');
 }
 async function api(path,method='GET',data){if(DEMO)return mockApi(path,method,data);const opt={method,credentials:'same-origin',cache:'no-store'};if(method!=='GET'){opt.headers={'content-type':'application/json','X-Requested-With':'PrintPilotMini'};opt.body=JSON.stringify(data)}const res=await fetch(path,opt),j=await res.json().catch(()=>({}));if(!res.ok)throw Error(j.error||'HTTP '+res.status);return j}
 function renderList(){
  const q=$('chatSearch').value.toLowerCase().trim(),rooms=state.rooms.filter(r=>(filter==='all'||filter==='unread'&&r.unread>0||r.kind===filter)&&(!q||[r.title,...(r.members||[])].some(x=>x.toLowerCase().includes(q))));
  const sum=state.rooms.reduce((n,r)=>n+Number(r.unread||0),0);$('unreadTotal').textContent=sum?sum+' ungelesen':'';
  $('chatList').replaceChildren();for(const r of rooms){
   const b=el('button','chat-room');b.type='button';b.setAttribute('aria-current',String(r.id===active));b.setAttribute('aria-label',r.title+', '+label(r)+(r.unread?', '+r.unread+' ungelesen':''));
   const a=el('span','avatar '+r.kind,short(r)),info=el('span','room-info');a.setAttribute('aria-hidden','true');info.append(el('strong','',r.title),el('span','room-meta',label(r)+(r.last_at?' · '+time(r.last_at):'')));b.append(a,info);if(r.unread)b.append(el('span','unread',String(r.unread)));b.onclick=()=>openRoom(r.id,true);$('chatList').append(b);
  }if(!rooms.length)$('chatList').append(el('p','empty-state','Keine passenden Chats.'));
  document.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('selected',b.dataset.filter===filter);b.setAttribute('aria-pressed',String(b.dataset.filter===filter))});
 }
 function renderHeader(){const r=room();if(!r)return;$('chatHead').hidden=false;$('roomAvatar').className='avatar '+r.kind;$('roomAvatar').textContent=short(r);$('roomTitle').textContent=r.title;$('roomMembers').textContent=label(r)+' · '+r.members.join(', ');$('composer').hidden=false;$('chatFoot').textContent=DEMO?'Nur lokal · keine echte Nachricht':'Test-Pilot · serverseitig verschlüsselt, nicht Ende-zu-Ende';}
 function renderMessages(mode='bottom'){
  const view=$('history'),oldScroll=view.scrollTop,oldHeight=view.scrollHeight,nearEnd=oldHeight-oldScroll-view.clientHeight<110;
  view.replaceChildren();if(older)view.append(btn('Ältere Nachrichten laden',loadOlder,'btn older'));
  if(!messages.length)view.append(el('p','empty-state','Noch keine Nachrichten. Starte das Gespräch.'));
  let previousDay='';for(const m of messages){const d=day(m.created_at);if(d!==previousDay){view.append(el('div','day-marker',d));previousDay=d}
   const node=el('div','message'+(m.own?' own':'')),a=el('span','avatar',m.sender),wrap=el('div','bubble-wrap'),meta=el('div','bubble-meta');a.setAttribute('aria-hidden','true');
   meta.append(el('strong','',m.own?'Du':m.sender),el('span','',time(m.created_at)));wrap.append(meta,el('div','bubble',m.text));node.append(a,wrap);view.append(node);
  }
  if(mode==='prepend')view.scrollTop=view.scrollHeight-oldHeight+oldScroll;else if(mode==='bottom'||nearEnd)view.scrollTop=view.scrollHeight;else view.scrollTop=oldScroll;
 }
 const canRead=()=>!document.hidden&&(matchMedia('(min-width:761px)').matches||$('workspace').classList.contains('chat-open'))&&$('history').scrollHeight-$('history').scrollTop-$('history').clientHeight<110;
 async function markRead(id){if(id!==active||!messages.length||!canRead())return;try{await api(P+'/rooms/'+id+'/read','POST',{seq:messages.at(-1).seq});if(id===active){const r=room();if(r)r.unread=0;renderList()}}catch(e){if(id===active)$('chatError').textContent=e.message}}
 function merge(xs){const m=new Map(messages.map(x=>[x.seq,x]));for(const x of xs)m.set(x.seq,x);messages=[...m.values()].sort((a,b)=>a.seq-b.seq)}
 async function openRoom(id,openMobile=false){
  if(!state.rooms.some(r=>r.id===id)||sending)return;
  if(active)drafts.set(active,$('messageText').value);active=id;pending=null;messages=[];older=false;const token=++loadToken;loading=true;
  if(openMobile)$('workspace').classList.add('chat-open');renderList();renderHeader();$('messageText').value=drafts.get(id)||'';$('chatError').textContent='';$('history').replaceChildren(el('p','empty-state','Nachrichten werden geladen …'));
  try{const data=await api(P+'/rooms/'+id+'/messages');if(token!==loadToken)return;messages=data.messages;older=data.hasMore;renderMessages();await markRead(id)}catch(e){if(token===loadToken){$('chatError').textContent=e.message;$('history').replaceChildren(el('p','empty-state','Nachrichten konnten nicht geladen werden.'))}}finally{if(token===loadToken)loading=false}
 }
 async function loadOlder(){if(!active||!older||loading||!messages.length)return;const id=active,token=loadToken;loading=true;try{const d=await api(P+'/rooms/'+id+'/messages?before='+messages[0].seq);if(token!==loadToken)return;merge(d.messages);older=d.hasMore;renderMessages('prepend')}catch(e){if(token===loadToken)$('chatError').textContent=e.message}finally{if(token===loadToken)loading=false}}
 async function updateOverview(){const d=await api(P);state=d;$('newChat').disabled=state.people.length===0;renderList();$('listError').textContent='';return d}
 async function poll(){
  if(polling||document.hidden||sending||creating)return;polling=true;
  try{await updateOverview();if(active&&!room()){active=null;messages=[];drafts.clear();pending=null;$('messageText').value='';++loadToken;$('chatHead').hidden=true;$('composer').hidden=true;$('history').replaceChildren(el('p','empty-state','Gespräch nicht mehr verfügbar.'));$('workspace').classList.remove('chat-open');return}
   if(active&&!loading){const id=active,token=loadToken,last=messages.at(-1)?.seq||0,d=await api(P+'/rooms/'+id+'/messages?after='+last);if(token!==loadToken||sending)return;if(d.messages.length){merge(d.messages);renderMessages('keep')}if(!d.hasMore&&room()?.unread)await markRead(id)}
  }catch(e){$('listError').textContent=e.message;if(!DEMO){++loadToken;active=null;loading=false;messages=[];drafts.clear();pending=null;$('messageText').value='';state={me:'',people:[],rooms:[]};$('chatList').replaceChildren(el('p','empty-state','Messenger nicht verfügbar.'));$('history').replaceChildren(el('p','empty-state','Messenger nicht verfügbar.'));$('chatHead').hidden=true;$('composer').hidden=true;$('newChat').disabled=true;$('workspace').classList.remove('chat-open')}}finally{polling=false}
 }
 $('composer').onsubmit=async e=>{e.preventDefault();if(!active||sending||loading)return;const id=active,text=$('messageText').value.trim();if(!text)return;
  if(!pending||pending.id!==id||pending.text!==text)pending={id,text,client_id:crypto.randomUUID()};
  sending=true;$('send').disabled=true;$('messageText').disabled=true;$('chatError').textContent='';
  try{
   await api(P+'/rooms/'+id+'/messages','POST',{text,client_id:pending.client_id});
   if(id===active){$('messageText').value='';drafts.delete(id);pending=null;
    // Do not jump the history cursor to the just-sent sequence: concurrent incoming messages might precede it.
    try{let d;for(let page=0;page<10;page++){d=await api(P+'/rooms/'+id+'/messages?after='+(messages.at(-1)?.seq||0));merge(d.messages);if(!d.hasMore)break}
     renderMessages();if(!d?.hasMore)await markRead(id);else $('chatError').textContent='Nachricht gespeichert; weiterer Verlauf wird geladen.';
    }catch(err){$('chatError').textContent='Nachricht gespeichert; Verlauf konnte nicht aktualisiert werden.'}
   }
   await updateOverview();
  }catch(err){$('chatError').textContent=err.message}finally{sending=false;$('send').disabled=false;$('messageText').disabled=false}
 };
 $('messageText').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();$('composer').requestSubmit()}});
 function paintParticipants(){const group=$('newKind').value==='group';$('groupNameLabel').hidden=!group;$('groupName').required=group;$('participants').replaceChildren();for(const p of state.people){const l=el('label','participant'),i=el('input');i.type=group?'checkbox':'radio';i.name='person';i.value=p;l.append(i,el('span','',p));$('participants').append(l)}}
 $('newChat').onclick=()=>{$('newForm').reset();$('newError').textContent='';paintParticipants();$('newDialog').showModal()};
 $('newKind').onchange=paintParticipants;
 $('newForm').onsubmit=async e=>{e.preventDefault();if(creating)return;const kind=$('newKind').value,members=[...$('participants').querySelectorAll('input:checked')].map(i=>i.value),title=$('groupName').value.trim();if(!members.length||members.length>19||kind==='direct'&&members.length!==1||kind==='group'&&!title){$('newError').textContent='Teilnehmer und ggf. Gruppenname auswählen';return}
  creating=true;$('createChat').disabled=true;$('newError').textContent='';try{const r=await api(P+'/rooms','POST',{kind,members,title});await updateOverview();$('newDialog').close();filter='all';$('chatSearch').value='';await openRoom(r.id,true)}catch(err){$('newError').textContent=err.message}finally{creating=false;$('createChat').disabled=false}
 };
 for(const id of ['closeDialog','cancelDialog'])$(id).onclick=()=>{if(!creating)$('newDialog').close()};$('newDialog').addEventListener('cancel',e=>{if(creating)e.preventDefault()});
 $('chatSearch').oninput=renderList;document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;renderList()});
 $('backList').onclick=()=>{$('workspace').classList.remove('chat-open');renderList()};
 $('refreshChat').onclick=()=>poll();
 $('history').addEventListener('scroll',()=>{if(active&&room()?.unread&&canRead()&&!loading&&!sending)markRead(active)});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){poll();if(active)markRead(active)}});
 (async()=>{try{await updateOverview();if(state.rooms.length)await openRoom(state.rooms[0].id,false)}catch(e){$('listError').textContent=e.message;$('chatList').replaceChildren(el('p','empty-state','Messenger nicht verfügbar.'));$('history').replaceChildren(el('p','empty-state','Keine Nachrichten geladen.'))}})();
 if(!DEMO)setInterval(poll,10000);
})();`;
