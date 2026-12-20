// An explicitly opened security dialog; no auto-confirmation or trust override.
export function mountSecurityView(doc,dialog,session,{onError=()=>{},onChanged=()=>{}}={}){
 const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 let token=0,busy=false,polling=false,disposed=false,timer=null,signature=null,pendingPrompt=null,notice=null;
 const button=(label,fn)=>{const b=el('button','btn',label);b.type='button';b.onclick=fn;return b};
 const stop=()=>{token++;signature=null;notice=null;pendingPrompt?.();pendingPrompt=null;clearInterval(timer);timer=null;session.verification?.cancel().catch(()=>{});dialog.replaceChildren()};
 const close=()=>{stop();dialog.close()};
 dialog.onclose=stop;dialog.oncancel=e=>{e.preventDefault();close()};
 function confirmKey(key){
  return new Promise(resolve=>{
   if(!dialog.open||disposed){resolve(false);return}
   const displayed=el('p','participant',key),check=el('input');check.type='checkbox';
   const label=el('label','participant');label.append(check,el('span','','Ich habe den Schlüssel außerhalb von PrintPilot sicher gespeichert.'));
   const confirm=button('Schlüssel gesichert',()=>{if(check.checked)finish(true)});confirm.disabled=true;
   check.onchange=()=>{confirm.disabled=!check.checked};
   function finish(ok){pendingPrompt=null;displayed.textContent='';key='';dialog.replaceChildren(el('p','','Schlüsselspeicher wird eingerichtet …'));resolve(ok)}
   pendingPrompt=()=>finish(false);
   dialog.replaceChildren(el('h2','','Wiederherstellungsschlüssel'),el('p','','Dieser Schlüssel schützt auch deine verschlüsselten Nachrichten. Bewahre ihn getrennt und sicher auf. Gib ihn niemals an andere weiter.'),displayed,label,confirm,button('Abbrechen',()=>finish(false)),button('Schließen',close));
  });
 }
 function inputKey(){
  return new Promise(resolve=>{
   if(!dialog.open||disposed){resolve(null);return}
   const field=el('input');field.type='password';field.autocomplete='off';field.spellcheck=false;field.autocapitalize='off';field.setAttribute('aria-label','Wiederherstellungsschlüssel');
   function finish(value){pendingPrompt=null;field.value='';dialog.replaceChildren(el('p','','Wiederherstellung wird geprüft …'));resolve(value)}
   pendingPrompt=()=>finish(null);
   dialog.replaceChildren(el('h2','','Schlüssel wiederherstellen'),el('p','','Gib deinen zuvor sicher gespeicherten Wiederherstellungsschlüssel ein.'),field,button('Wiederherstellen',()=>{if(field.value.trim()&&field.value.length<=128)finish(field.value.trim())}),button('Abbrechen',()=>finish(null)),button('Schließen',close));
  });
 }
 async function recover(kind){
  const t=token;
  try{
   if(kind==='restore'){
    let key=await inputKey();if(!key||t!==token)return;
    const task=session.recovery.restore(key);key='';const result=await task;
    if(t===token)notice=result.ready?'Wiederherstellung abgeschlossen. Importierte Nachrichtenschlüssel: '+result.imported+' von '+result.total+'.':'Wiederherstellung nicht vollständig.';
   }else{
    await session.recovery[kind](key=>t===token?confirmKey(key):false);
    if(t===token)notice='Wiederherstellungsschlüssel eingerichtet.';
   }
   if(t===token)await onChanged();
  }catch{if(t===token)notice='Vorgang nicht abgeschlossen. Prüfe deinen Schlüssel oder die Geräteverifizierung. Bestehende Schlüssel werden nicht zurückgesetzt.'}
 }
 async function execute(fn){
  if(busy||disposed||!dialog.open)return;busy=true;signature=null;const t=token;
  try{await fn()}catch{if(t===token){stop();dialog.replaceChildren(el('p','','Verifizierung nicht möglich. Bitte erneut öffnen.'),button('Schließen',close));onError()}}
  finally{busy=false;if(t===token)await draw()}
 }
 async function tick(){
  // While the user is reading/entering a recovery key, keep checking access;
  // ordinary rendering is paused so we never overwrite a live prompt.
  if(pendingPrompt&&dialog.open&&!disposed){
   if(polling)return;polling=true;const t=token;
   try{await session.status()}catch{if(t===token){stop();dialog.replaceChildren(el('p','','Zugriff nicht bestätigt.'),button('Schließen',close));onError()}}
   finally{polling=false}
   return;
  }
  await draw();
 }
 async function draw(){
  if(disposed||busy||polling||!dialog.open)return;polling=true;const t=token;
  try{
   const [status,devices,step,requests,recovery]=await Promise.all([session.status(),session.devices(),session.verification.state(),session.verification.list(),session.recovery?.state()]);
   if(t!==token||!dialog.open||disposed)return;
   const next=JSON.stringify([status,devices,step,requests,recovery,notice]);if(next===signature)return;signature=next;
   const body=[el('h2','','Geräte & Sicherheit'),el('p','',status.ready?'Gerät verifiziert und Schlüsselspeicher eingerichtet.':'Gerät noch nicht vollständig eingerichtet.')];
   if(notice)body.push(el('p','',notice));
   if(step){
    body.push(el('h3','','Geräteverifizierung'),el('p','','Gegenstelle: '+(devices.find(d=>d.id===step.deviceId)?.name||step.deviceId)+' ('+step.deviceId+')'));
    const action=(label,fn)=>button(label,()=>execute(fn));
    switch(step.stage){
     case 'accept':body.push(el('p','','Hast du diese Anfrage auf deinem anderen Gerät gestartet?'),action('Anfrage annehmen',session.verification.accept));break;
     case 'start':body.push(action('Sicherheitscode anzeigen',session.verification.start));break;
     case 'compare':
      body.push(el('p','','Vergleiche den Code auf beiden Geräten. Bestätige nur, wenn alle Zeichen genau übereinstimmen.'));
      if(step.emoji)body.push(el('p','participant',step.emoji.map(e=>e[0]+' '+e[1]).join(' · ')));
      if(step.decimal)body.push(el('p','participant',step.decimal.join(' – ')));
      body.push(action('Codes stimmen überein',session.verification.confirm),action('Codes stimmen nicht überein',session.verification.mismatch));break;
     case 'waitingForPeer':body.push(el('p','','Warte auf die Bestätigung am anderen Gerät.'));break;
     case 'waitingForTrust':body.push(el('p','','Warte auf die Bestätigung durch Matrix.'));break;
     case 'verified':body.push(el('p','','Gerät erfolgreich verifiziert.'),action('Fertig',async()=>{await session.verification.cancel();await onChanged()}));break;
     case 'cancelled':body.push(el('p','','Verifizierung abgebrochen.'),action('Zurück',session.verification.cancel));break;
     default:body.push(el('p','','Warte auf das andere Gerät.'));
    }
    if(!['verified','cancelled'].includes(step.stage))body.push(action('Verifizierung abbrechen',session.verification.cancel));
   }else{
    if(recovery){
     body.push(el('h3','','Wiederherstellung'));
     if(recovery.stage==='initialize'&&recovery.canInitialize)body.push(button('Verschlüsselung einrichten',()=>execute(()=>recover('initialize'))));
     else if(recovery.stage==='initialize')body.push(el('p','','Die Ersteinrichtung benötigt eine bestätigte Anmeldung und ein einziges registriertes Gerät.'));
     else if(recovery.stage==='setup')body.push(button('Wiederherstellungsschlüssel erstellen',()=>execute(()=>recover('setup'))));
     else if(recovery.stage==='restore')body.push(button('Mit Wiederherstellungsschlüssel wiederherstellen',()=>execute(()=>recover('restore'))));
     else if(recovery.stage==='verify')body.push(el('p','','Verifiziere dieses Gerät zunächst über ein bestehendes Gerät.'));
     else if(recovery.stage==='incomplete')body.push(el('p','','Der vorhandene Schlüsselspeicher ist unvollständig. Kein automatischer Reset.'));
    }
    for(const d of devices){
     const n=el('div','participant');n.append(el('span','',d.name+(d.current?' · Dieses Gerät':'')+(d.signed?' · Verifiziert':' · Nicht verifiziert')));
     if(status.signed&&!d.current&&!d.signed&&!d.blocked)n.append(button('Verifizieren',()=>execute(()=>session.verification.request(d.id))));body.push(n);
    }
    for(const r of requests)body.push(el('p','','Verifizierungsanfrage · '+(devices.find(d=>d.id===r.deviceId)?.name||r.deviceId)),button('Anfrage öffnen',()=>execute(()=>session.verification.select(r.id))));
   }
   body.push(button('Schließen',close));dialog.replaceChildren(...body);
  }catch{if(t===token){stop();dialog.replaceChildren(el('p','','Zugriff nicht bestätigt.'),button('Schließen',close));onError()}}
  finally{polling=false}
 }
 return Object.freeze({async open(){if(disposed||dialog.open)return;token++;dialog.replaceChildren(el('p','','Gerätestatus wird geprüft …'),button('Schließen',close));dialog.showModal();timer=setInterval(tick,1000);await draw()},close,dispose(){disposed=true;close()}});
}
