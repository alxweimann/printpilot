// Protected, test-only administration UI. Do not mount in the public preview.
const style=`*{box-sizing:border-box}html{color-scheme:dark}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 90% 0,#223149 0,transparent 55%),#111925;color:#e8eef9;font:14px/1.5 system-ui,-apple-system,sans-serif}main{max-width:780px;margin:auto;padding:clamp(20px,5vw,56px)}a{color:#a8c9fb;text-decoration:none}a:hover{text-decoration:underline}h1{font-size:clamp(26px,5vw,36px);letter-spacing:-.04em;margin:12px 0 0}p{color:#a4b4c8;margin:6px 0 20px}header{margin-bottom:26px}.eyebrow{font-size:11px;letter-spacing:.1em;color:#a6e7d4;font-weight:700}.panel{background:#1b2636c9;border:1px solid #ffffff0f;border-radius:20px;box-shadow:0 12px 40px #0002;overflow:hidden}.module{display:grid;grid-template-columns:42px 1fr auto;align-items:center;gap:14px;padding:20px 22px;border-bottom:1px solid #ffffff0d}.module:last-child{border-bottom:0}.symbol{display:grid;place-items:center;width:42px;height:42px;border-radius:13px;font-size:21px;color:#162238}.module h2{margin:0;color:#e8eef9;font-size:15px}.module p{font-size:12px;margin:3px 0 0}.control{display:flex;align-items:center;gap:10px;font-size:12px;color:#abbdd0;cursor:pointer}.control input{appearance:none;display:block;width:45px;height:26px;border-radius:20px;background:#465365;position:relative;cursor:pointer;transition:background .18s}.control input:after{content:'';position:absolute;top:3px;left:3px;width:20px;height:20px;background:#e8eef9;border-radius:50%;transition:transform .18s}.control input:checked{background:#a6e7d4}.control input:checked:after{transform:translateX(19px);background:#193e37}.control input:focus-visible,button:focus-visible,a:focus-visible{outline:2px solid #adcbff;outline-offset:3px}.control input:disabled{opacity:.5;cursor:wait}.footer{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:14px;margin-top:24px}.actions{display:flex;gap:10px}button{font:inherit;font-weight:700;border-radius:10px;border:0;padding:12px 18px;cursor:pointer;background:#accbff;color:#152238}button.secondary{color:#d8e6f8;background:#2c394d}button:disabled{opacity:.4;cursor:default}#status{margin-top:12px;min-height:24px;color:#a6e7d4}#status.error{color:#ffb6aa}.notice{padding:14px 18px;background:#293448;border-radius:12px;color:#c5d0e0;margin:20px 0;font-size:13px}.tabs{display:flex;gap:8px;flex-wrap:wrap;margin:20px 0}.tabs a{border:1px solid #ffffff16;border-radius:10px;background:#1a2535;padding:9px 14px;font-weight:650}.tabs a[aria-current="page"]{background:#accbff;color:#152238;border-color:#accbff}.user-select{display:block;width:100%;margin:7px 0 16px;padding:12px 14px;border:1px solid #ffffff22;border-radius:11px;background:#223046;color:#edf3fc;font:inherit}.user-info{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px;color:#b9c9de}.role-tag{background:#334254;color:#d4e4ff;padding:3px 8px;border-radius:6px;font-size:11px;font-weight:800;letter-spacing:.03em}.control .access-state{width:125px;text-align:right}.control input:disabled{cursor:default}.global-state{font-size:11px;display:block;margin-top:3px;color:#aabed2}.account-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.account-form{padding:20px}.account-form label{display:block;font-weight:650}.account-form input:not([type=checkbox]),.account-form select{width:100%;margin:7px 0 0;padding:12px;border:1px solid #ffffff22;border-radius:10px;background:#223046;color:#edf3fc;font:inherit}.account-form input:disabled,.account-form select:disabled{opacity:.65}.account-form .wide{grid-column:1/-1}.account-active{display:flex;align-items:center;gap:10px;padding:12px 0}.account-active input{accent-color:#a6e7d4;width:19px;height:19px}.audit-entry{padding:13px 18px;border-bottom:1px solid #ffffff0d;overflow-wrap:anywhere}.audit-entry:last-child{border:0}.audit-entry strong{display:block}.audit-entry small{color:#aabed2}.account-actions{margin-top:20px;display:flex;flex-wrap:wrap;gap:8px}.account-actions a{align-self:center}.account-form .help{margin:4px 0 0;font-size:12px;color:#aabed2}.account-header{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}.account-header button{padding:9px 13px}.links{display:grid;gap:10px}.links a{padding:16px;border-radius:12px;background:#202d40;font-weight:650}@media(max-width:480px){.account-grid{grid-template-columns:1fr}.account-form{padding:16px}.module{grid-template-columns:34px 1fr auto;gap:10px;padding:16px 12px}.symbol{width:34px;height:34px;font-size:16px}.control span{display:none}.footer{align-items:stretch}.actions{width:100%}.actions button{flex:1}}`;
export const modules=[
 {id:'production',name:'Produktionsplanung',detail:'Dark-Timeline, Aufträge, Maschinen und Weiterverarbeitung',color:'#afccff',symbol:'▦',path:'/preview-21'},
 {id:'comments',name:'Auftragskommentare',detail:'Kommunikation in Aufträgen · benötigt Produktionsplanung',color:'#ddc7ff',symbol:'◌'},
 {id:'materials',name:'Materiallager',detail:'Materialstamm, Bestände, Warnungen und Lagerbewegungen',color:'#a6e7d4',symbol:'▣',path:'/materials'},
 {id:'purchases',name:'Bestellwesen',detail:'Lieferanten, Anforderungen und Wareneingang · benötigt Materiallager',color:'#ffd2a9',symbol:'▤',path:'/purchases'},
 {id:'messenger',name:'Messenger (Pilot)',detail:'Oberfläche freischaltbar; Versand bleibt bis zur Sicherheitsfreigabe gesperrt.',color:'#ffc0d9',symbol:'◉',path:'/messenger'},
 {id:'periodicals',name:'Periodika',detail:'Wiederkehrende Ausgaben und feste Termine in der Timeline',color:'#b8dacf',symbol:'↻',path:'/periodicals'},
 {id:'personnel',name:'Personalverwaltung',detail:'Urlaubskonten, Anträge und Abwesenheiten in der Timeline',color:'#b7d9a8',symbol:'♙',path:'/personnel'},
 {id:'adressmanager',name:'AdressManager',detail:'Lokaler Excel-/CSV-Import, Sortierung, GiroCodes und InDesign-Ausgabe',color:'#a9c5e0',symbol:'▧',path:'/adressmanager/'},
 {id:'toolsammlung',name:'Toolsammlung',detail:'InDesign-Skripte, Druckvorstufe und geschützte Downloads',color:'#dac5f1',symbol:'↧',path:'/toolsammlung/'},
 {id:'pdfstudio',name:'PDF Studio',detail:'Druckdaten prüfen, korrigieren und ausschießen · Verarbeitung am Arbeitsplatz',color:'#b8dacf',symbol:'▤',path:'/pdf-studio/'}
];
const html=(title,body,script='')=>`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · PrintPilot</title><style>${style}</style></head><body><main>${body}</main>${script?'<script>'+script+'</script>':''}</body></html>`;
const tabs=page=>`<nav class="tabs" aria-label="Administration"><a href="/settings"${page==='global'?' aria-current="page"':''}>Globale Module</a><a href="/settings/users"${page==='users'?' aria-current="page"':''}>Benutzerrechte</a><a href="/settings/accounts"${page==='accounts'?' aria-current="page"':''}>Benutzerverwaltung</a><a href="/settings/messenger">Messenger-Geräte</a></nav>`;
export function settingsHtml(){
 const rows=modules.map(m=>`<section class="module"><div class="symbol" style="background:${m.color}" aria-hidden="true">${m.symbol}</div><div><h2><label for="${m.id}">${m.name}</label></h2><p>${m.detail}</p></div><label class="control"><span id="label-${m.id}">–</span><input id="${m.id}" type="checkbox" role="switch" aria-label="${m.name}" disabled></label></section>`).join('');
 return html('Modulverwaltung',`<a href="/">‹ PrintPilot</a><header><div class="eyebrow">SUPERADMIN · 2.1 TEST</div><h1>Modulverwaltung</h1><p>Lege fest, welche Module in PrintPilot verfügbar sind.</p></header>${tabs('global')}<div class="panel">${rows}</div><div class="notice">Deaktivierte Module sind für alle Benutzer gesperrt. Vorhandene Daten bleiben erhalten. Die Modulverwaltung bleibt immer erreichbar.</div><div class="footer"><div id="count" aria-live="polite">Einstellungen werden geladen …</div><div class="actions"><button id="reset" class="secondary" disabled>Verwerfen</button><button id="save" disabled>Speichern</button></div></div><div id="status" role="status" aria-live="polite"></div>`,String.raw`
const ids=['production','comments','materials','purchases','messenger','periodicals','personnel','adressmanager','toolsammlung','pdfstudio'],byId=id=>document.getElementById(id);
let saved=null,revision=null,busy=false;
const current=()=>Object.fromEntries(ids.map(id=>[id,byId(id).checked]));
function paint(){
 const state=current(),dirty=!!saved&&ids.some(id=>state[id]!==saved[id]);
 ids.forEach(id=>{byId(id).disabled=busy||!saved;byId('label-'+id).textContent=state[id]?'Aktiv':'Aus';});
 byId('count').textContent=saved?ids.filter(id=>state[id]).length+' von '+ids.length+' Modulen aktiv':'Einstellungen werden geladen …';
 byId('save').disabled=busy||!dirty;byId('reset').disabled=busy||!dirty;
}
function status(message,error=false){byId('status').textContent=message;byId('status').className=error?'error':'';}
function loadState(data){revision=data.revision;saved=data.modules;ids.forEach(id=>{byId(id).checked=saved[id];});}
async function load(){busy=true;paint();try{const r=await fetch('/api/v2/test/modules');if(!r.ok)throw Error('Einstellungen konnten nicht geladen werden.');loadState(await r.json());}catch(e){status(e.message,true);}finally{busy=false;paint();}}
ids.forEach(id=>byId(id).addEventListener('change',()=>{
 if(id==='production'&&!byId(id).checked)byId('comments').checked=false;
 if(id==='materials'&&!byId(id).checked)byId('purchases').checked=false;
 if(id==='comments'&&byId(id).checked)byId('production').checked=true;
 if(id==='purchases'&&byId(id).checked)byId('materials').checked=true;
 status('Noch nicht gespeichert.');paint();
}));
byId('reset').addEventListener('click',()=>{ids.forEach(id=>{byId(id).checked=saved[id];});status('Änderungen verworfen.');paint();});
byId('save').addEventListener('click',async()=>{
 const state=current();busy=true;paint();
 try{const r=await fetch('/api/v2/test/modules',{method:'PUT',headers:{'Content-Type':'application/json','X-Requested-With':'PrintPilotMini'},body:JSON.stringify({revision,modules:state})});
 const data=await r.json();if(r.status===409){await load();status('Zwischenzeitlich geändert. Aktuelle Einstellungen geladen; bitte erneut prüfen.',true);return;}if(!r.ok)throw Error(data.error||'Speichern fehlgeschlagen.');loadState(data);status('Module gespeichert.');}
 catch(e){status(e.message,true);}finally{busy=false;paint();}
});
load();
`);
}
export function usersSettingsHtml(){
 const rows=modules.map(m=>`<section class="module"><div class="symbol" style="background:${m.color}" aria-hidden="true">${m.symbol}</div><div><h2><label for="${m.id}">${m.name}</label></h2><p>${m.detail}</p><small class="global-state" id="global-${m.id}"></small></div><label class="control"><span class="access-state" id="label-${m.id}">–</span><input id="${m.id}" type="checkbox" role="switch" aria-label="${m.name}" disabled></label></section>`).join('');
 return html('Benutzerrechte',`<a href="/">‹ PrintPilot</a><header><div class="eyebrow">SUPERADMIN · 2.1 TEST</div><h1>Benutzerrechte</h1><p>Weise jedem Konto individuell die benötigten Module zu.</p></header>${tabs('users')}<label for="userSelect"><strong>Benutzer</strong></label><select class="user-select" id="userSelect" disabled><option>Benutzer werden geladen …</option></select><div class="user-info"><span id="role" class="role-tag">–</span><span id="who"></span></div><div id="accountNotice" class="notice" hidden></div><div class="panel">${rows}</div><div class="footer"><div id="count" aria-live="polite">Einstellungen werden geladen …</div><div class="actions"><button id="reset" class="secondary" disabled>Verwerfen</button><button id="save" disabled>Speichern</button></div></div><div id="status" role="status" aria-live="polite"></div><div class="notice">Globale Sperren haben Vorrang. Individuelle Freigaben bleiben erhalten, wenn ein Modul vorübergehend global abgeschaltet wird. ADMIN, USER und DISPLAY behalten ihre jeweiligen Funktionsrechte.</div>`,String.raw`
const ids=['production','comments','materials','purchases','messenger','periodicals','personnel','adressmanager','toolsammlung','pdfstudio'],byId=id=>document.getElementById(id);
let data=null,currentUser=null,busy=false;
const current=()=>Object.fromEntries(ids.map(id=>[id,byId(id).checked]));
const editable=()=>!!currentUser&&currentUser.active&&!currentUser.superadmin;
const dirty=()=>editable()&&ids.some(id=>current()[id]!==currentUser.modules[id]);
function status(message,error=false){byId('status').textContent=message;byId('status').className=error?'error':'';}
function paint(){
 const state=current(),glob=data?.global||{},edit=editable();
 ids.forEach(id=>{
  const roleBlocked=['messenger','adressmanager','toolsammlung','pdfstudio'].includes(id)&&currentUser?.role==='DISPLAY';
  const allowed=!!state[id]&&!!glob[id]&&!!currentUser?.active&&!roleBlocked;
  byId(id).disabled=busy||!edit||roleBlocked;
  byId('label-'+id).textContent=allowed?'Zugriff erlaubt':state[id]?'Gesperrt':'Nicht zugewiesen';
  byId('global-'+id).textContent=glob[id]?'Global aktiv':'Global ausgeschaltet';
  if(roleBlocked)byId('global-'+id).textContent+=' · nur Mitarbeiter';
 });
 byId('count').textContent=currentUser?ids.filter(id=>state[id]&&glob[id]&&currentUser.active&&!(['messenger','adressmanager','toolsammlung','pdfstudio'].includes(id)&&currentUser.role==='DISPLAY')).length+' von '+ids.length+' Modulen nutzbar':'Keine Benutzer geladen';
 byId('save').disabled=busy||!dirty();byId('reset').disabled=busy||!dirty();
 byId('userSelect').disabled=busy||!data?.users?.length;
}
function choose(email){
 currentUser=data?.users.find(u=>u.email===email)||null;
 byId('role').textContent=currentUser?.role||'–';byId('who').textContent=currentUser?currentUser.initials+' · '+currentUser.email:'';
 const note=byId('accountNotice');note.hidden=!!currentUser&&editable()&&data.users.length>1;
 note.textContent=currentUser?.superadmin?'SUPERADMIN hat automatisch Zugriff auf alle global aktiven Module. Weitere Konten erscheinen hier, sobald sie eingerichtet sind.':currentUser&&!currentUser.active?'Dieses Konto ist inaktiv. Rechte können erst nach Aktivierung bearbeitet werden.':!currentUser?'Keine Benutzer vorhanden.':'Weitere Konten erscheinen nach ihrer Einrichtung.';
 ids.forEach(id=>{byId(id).checked=!!currentUser?.modules[id];});
 if(currentUser?.role==='DISPLAY'){byId('messenger').checked=false;byId('adressmanager').checked=false;byId('toolsammlung').checked=false;byId('pdfstudio').checked=false;}
 paint();
}
function loadData(next,preferred){
 data=next;const select=byId('userSelect');select.replaceChildren();
 for(const user of data.users){const node=document.createElement('option');node.value=user.email;node.textContent=user.initials+' · '+user.role+' · '+user.email+(user.active?'':' (inaktiv)');select.append(node);}
 if(preferred&&data.users.some(u=>u.email===preferred))select.value=preferred;
 choose(select.value);
}
async function load(preferred){
 busy=true;paint();
 try{const r=await fetch('/api/v2/test/user-modules');if(!r.ok)throw Error('Benutzer konnten nicht geladen werden.');loadData(await r.json(),preferred);}
 catch(e){status(e.message,true);}finally{busy=false;paint();}
}
byId('userSelect').addEventListener('change',()=>{
 if(dirty()&&!window.confirm('Ungespeicherte Benutzerrechte verwerfen?')){byId('userSelect').value=currentUser.email;return;}
 choose(byId('userSelect').value);status('');
});
ids.forEach(id=>byId(id).addEventListener('change',()=>{
 if(id==='production'&&!byId(id).checked)byId('comments').checked=false;
 if(id==='materials'&&!byId(id).checked)byId('purchases').checked=false;
 if(id==='comments'&&byId(id).checked)byId('production').checked=true;
 if(id==='purchases'&&byId(id).checked)byId('materials').checked=true;
 status('Noch nicht gespeichert.');paint();
}));
byId('reset').addEventListener('click',()=>{choose(currentUser.email);status('Änderungen verworfen.');});
byId('save').addEventListener('click',async()=>{
 if(!editable()||!dirty())return;
 const email=currentUser.email,revision=currentUser.revision,state=current();
 busy=true;paint();
 try{
  const r=await fetch('/api/v2/test/user-modules',{method:'PUT',headers:{'Content-Type':'application/json','X-Requested-With':'PrintPilotMini'},body:JSON.stringify({email,revision,modules:state})});
  const result=await r.json();
  if(r.status===409){await load(email);status('Zwischenzeitlich geändert. Aktuelle Rechte geladen; bitte erneut prüfen.',true);return;}
  if(!r.ok)throw Error(result.error||'Speichern fehlgeschlagen.');
  loadData(result,email);status('Benutzerrechte gespeichert.');
 }catch(e){status(e.message,true);}finally{busy=false;paint();}
});
load(new URLSearchParams(location.search).get('email'));
`);
}
export function landingHtml(flags,owner,role){
 const links=modules.filter(m=>m.path&&flags[m.id]&&(!['messenger','personnel','adressmanager','toolsammlung','pdfstudio'].includes(m.id)||role!=='display')).map(m=>`<a href="${m.path}">${m.name}</a>`).join('');
 return html('Start',`<header><div class="eyebrow">PRINTPILOT · 2.1 TEST</div><h1>Deine Module</h1></header><div class="links">${links||'<p>Keine Module freigeschaltet.</p>'}${owner?'<a href="/settings">Modulverwaltung · SUPERADMIN</a>':''}</div>`);
}
export function accountsHtml(){
 return html('Benutzerverwaltung',`<a href="/">‹ PrintPilot</a><header><div class="eyebrow">SUPERADMIN · 2.1 TEST</div><h1>Benutzerverwaltung</h1><p>Konten, Rollen und Zugang zur PrintPilot-Anwendung verwalten.</p></header>${tabs('accounts')}<div class="account-header"><label for="accountSelect"><strong>Benutzerkonto</strong></label><button id="new" disabled>+ Neuer Benutzer</button></div><select class="user-select" id="accountSelect" disabled><option>Konten werden geladen …</option></select><div class="panel account-form"><form id="accountForm"><div class="account-grid"><div class="wide"><label for="email">E-Mail-Adresse</label><input id="email" type="email" maxlength="254" required disabled autocomplete="off"><p class="help">Identität für Cloudflare Access; nach Anlage nicht änderbar.</p></div><div><label for="initials">Mitarbeiterkürzel</label><input id="initials" maxlength="4" minlength="2" pattern="[A-Za-z0-9]{2,4}" required disabled autocomplete="off"></div><div><label for="accountRole">Rolle</label><select id="accountRole" disabled><option value="USER">USER – Mitarbeiter</option><option value="ADMIN">ADMIN – Administrator</option><option value="DISPLAY">DISPLAY – Nur Anzeige</option><option value="SUPERADMIN">SUPERADMIN</option></select></div><div class="wide account-active"><input id="active" type="checkbox" disabled><label for="active">PrintPilot-Konto aktiv</label></div></div><div class="notice" id="accountHelp">Konten werden geladen …</div><div class="account-actions"><button id="saveAccount" type="submit" disabled>Speichern</button><button id="cancel" type="button" class="secondary" disabled>Verwerfen</button><a id="rights" href="/settings/users" hidden>Module zuweisen</a></div></form><div id="status" role="status" aria-live="polite"></div></div><div class="notice"><strong>Cloudflare-Zugang bleibt separat</strong><p style="margin:5px 0 0">Ein aktives PrintPilot-Konto allein erlaubt noch keinen Login. Die E-Mail muss zusätzlich in Cloudflare Access freigegeben sein. Derzeit ist dort ausschließlich der SUPERADMIN zugelassen. Diese Seite verändert keine Access-Regel und verschickt keine Einladung.</p></div><h2 style="font-size:17px">Letzte Kontoänderungen</h2><div class="panel" id="history"><div class="audit-entry">Protokoll wird geladen …</div></div>`,String.raw`
const byId=id=>document.getElementById(id);
let data=null,current=null,creating=false,busy=false;
const form=()=>({email:byId('email').value.trim().toLowerCase(),initials:byId('initials').value.trim().toUpperCase(),role:byId('accountRole').value,active:byId('active').checked});
const dirty=()=>creating?!!(form().email||form().initials):!!current&&!current.superadmin&&['initials','role','active'].some(k=>form()[k]!==current[k]);
function status(message,error=false){byId('status').textContent=message;byId('status').className=error?'error':'';}
function paint(){
 const editable=!!data&&(creating||!!current&&!current.superadmin);
 byId('new').disabled=busy||!data;byId('accountSelect').disabled=busy||!data?.users.length;
 byId('email').disabled=busy||!creating;
 for(const id of ['initials','accountRole'])byId(id).disabled=busy||!editable;
 byId('active').disabled=busy||!editable||creating;
 byId('accountRole').querySelector('[value="SUPERADMIN"]').disabled=true;
 byId('saveAccount').disabled=busy||!editable||!dirty();
 byId('saveAccount').textContent=creating?'Inaktiv anlegen':'Speichern';
 byId('cancel').disabled=busy||(!creating&&!dirty());
 const link=byId('rights');link.hidden=creating||!current||current.superadmin||!current.active;
 if(!link.hidden)link.href='/settings/users?email='+encodeURIComponent(current.email);
}
function choose(email){
 creating=false;current=data?.users.find(u=>u.email===email)||null;
 byId('accountSelect').value=current?.email||'';
 byId('email').value=current?.email||'';byId('initials').value=current?.initials||'';byId('accountRole').value=current?.role||'USER';byId('active').checked=!!current?.active;
 byId('accountHelp').textContent=current?.superadmin?'Dieses SUPERADMIN-Konto ist vor Änderungen und Deaktivierung geschützt.':current?.active?'Konto ist in PrintPilot aktiv. Modulrechte und Cloudflare-Zugang bleiben getrennt.':'Konto ist inaktiv. Anmeldung und API-Zugriffe werden verweigert; bisherige Daten und Modulrechte bleiben erhalten.';
 paint();
}
function create(){
 creating=true;current=null;byId('accountSelect').value='';byId('email').value='';byId('initials').value='';byId('accountRole').value='USER';byId('active').checked=false;
 byId('accountHelp').textContent='Neue Konten werden inaktiv und ohne Modulrechte gespeichert. Du kannst sie danach gezielt aktivieren.';status('');paint();byId('email').focus();
}
function renderHistory(){
 const box=byId('history');box.replaceChildren();
 if(!data.history.length){const e=document.createElement('div');e.className='audit-entry';e.textContent='Noch keine Kontoänderungen.';box.append(e);return;}
 for(const event of data.history){
  const e=document.createElement('div');e.className='audit-entry';const title=document.createElement('strong');
  title.textContent=(event.action==='account-create'?'Konto angelegt':'Konto geändert')+' · '+event.email;
  const detail=document.createElement('div'),desc=u=>u?u.initials+' · '+u.role+' · '+(u.active?'Aktiv':'Inaktiv'):'–';
  detail.textContent=event.before?desc(event.before)+' → '+desc(event.after):desc(event.after);
  const meta=document.createElement('small');const date=new Date(event.timestamp.replace(' ','T')+'Z');
  meta.textContent=(Number.isNaN(date.valueOf())?event.timestamp:date.toLocaleString('de-DE',{timeZone:'Europe/Berlin'}))+' · '+event.actor;
  e.append(title,detail,meta);box.append(e);
 }
}
function loadData(next,preferred){
 data=next;const list=byId('accountSelect');list.replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent='Neues Konto';blank.disabled=true;list.append(blank);
 for(const u of data.users){const node=document.createElement('option');node.value=u.email;node.textContent=u.initials+' · '+u.role+' · '+u.email+(u.active?'':' (inaktiv)');list.append(node);}
 choose(data.users.some(u=>u.email===preferred)?preferred:data.users[0]?.email);renderHistory();
}
async function load(preferred){
 busy=true;paint();
 try{const r=await fetch('/api/v2/test/accounts');if(!r.ok)throw Error('Konten konnten nicht geladen werden.');loadData(await r.json(),preferred);}
 catch(e){status(e.message,true);}finally{busy=false;paint();}
}
function confirmDiscard(){return !dirty()||window.confirm('Ungespeicherte Änderungen verwerfen?');}
byId('new').addEventListener('click',()=>{if(confirmDiscard())create();});
byId('accountSelect').addEventListener('change',()=>{const email=byId('accountSelect').value;if(!confirmDiscard()){byId('accountSelect').value=current?.email||'';return;}choose(email);status('');});
byId('cancel').addEventListener('click',()=>{choose(current?.email||data.users[0]?.email);status('Änderungen verworfen.');});
for(const id of ['email','initials','accountRole','active'])byId(id).addEventListener('input',()=>{status('Noch nicht gespeichert.');paint();});
byId('accountForm').addEventListener('submit',async e=>{
 e.preventDefault();if(!dirty()||busy)return;
 const f=form(),isNew=creating,body=isNew?{email:f.email,initials:f.initials,role:f.role}:{...f,revision:current.revision};
 if(!isNew&&current.active&&!f.active&&!window.confirm('Konto deaktivieren? Der Benutzer verliert den PrintPilot-Zugriff.'))return;
 busy=true;paint();
 try{const r=await fetch('/api/v2/test/accounts',{method:isNew?'POST':'PUT',headers:{'Content-Type':'application/json','X-Requested-With':'PrintPilotMini'},body:JSON.stringify(body)});const result=await r.json();if(!r.ok)throw Error(result.error||'Speichern fehlgeschlagen.');loadData(result,f.email);status(isNew?'Konto inaktiv angelegt.':'Konto gespeichert.');}
 catch(e){status(e.message,true);}finally{busy=false;paint();}
});
load();
`);
}

