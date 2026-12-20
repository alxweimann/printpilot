// Connect the existing isolated shell to the controlled browser lifecycle.
// The caller supplies real broker/auth callbacks; never expose tokens or SDK.
import {openMatrixDeviceSession} from './browser-device-session.mjs';
import {mountMatrixMessenger} from './chat-view.mjs';
import {promptDevicePassphrase} from './device-unlock-view.mjs';
export async function mountBrowserMatrixMessenger(doc,options){
 const lock=doc.getElementById('matrixLock'),logout=doc.getElementById('matrixLogout');
 if(!lock||!logout)throw Error('Isolated Matrix shell required');
 let view,device,ending=false;
 const status=doc.getElementById('listError');
 const clear=reason=>{
  ending=true;view?.close();lock.disabled=logout.disabled=true;
  status.textContent=reason==='logged-out'?'Gerät wird abgemeldet; lokale Schlüssel werden entfernt …':reason==='access-lost'?'Zugriff entzogen oder nicht bestätigt. Bitte erneut anmelden.':'Messenger gesperrt.';
 };
 lock.disabled=logout.disabled=true;
 try{
  device=await openMatrixDeviceSession({...options,unlock:options?.unlock??(details=>promptDevicePassphrase(doc,{...details,lifecycle:options?.lifecycle})),onClosed:reason=>{clear(reason);options?.onClosed?.(reason)}});
  if(ending)throw Error('Sitzung beendet');
  view=mountMatrixMessenger(doc,device.ui);await view.ready;
  if(ending)throw Error('Sitzung beendet');
  lock.disabled=logout.disabled=false;
  lock.onclick=()=>device.lock().catch(()=>{status.textContent='Messenger gesperrt. Bitte Seite schließen.'});
  logout.onclick=()=>{
   const dialog=doc.createElement('dialog'),heading=doc.createElement('h2'),copy=doc.createElement('p'),confirm=doc.createElement('button'),cancel=doc.createElement('button');
   heading.textContent='Dieses Gerät abmelden?';
   copy.textContent='Die lokale verschlüsselte Schlüsselablage wird entfernt. Für eine erneute Einrichtung benötigst du ein verifiziertes Gerät oder deinen Wiederherstellungsschlüssel.';
   confirm.textContent='Gerät abmelden';cancel.textContent='Abbrechen';confirm.type=cancel.type='button';
   confirm.className=cancel.className='btn';dialog.setAttribute('aria-label','Gerät abmelden');
   const dismiss=()=>{dialog.close();dialog.remove()};
   cancel.onclick=dismiss;dialog.oncancel=e=>{e.preventDefault();dismiss()};
   confirm.onclick=async()=>{dismiss();try{
    const r=await device.logout({confirmed:true});
    const retired=options?.retireDevice?await options.retireDevice():{allowed:true};
    status.textContent=r.remoteRevoked&&r.localRemoved&&retired.allowed===true?'Gerät abgemeldet; lokale Schlüsselablage entfernt.':'Lokal gesperrt. Abmeldung oder Löschung nicht vollständig bestätigt.';
   }catch{status.textContent='Messenger gesperrt. Abmeldung nicht bestätigt.'}};
   dialog.append(heading,copy,confirm,cancel);doc.body.append(dialog);dialog.showModal();
  };
  return Object.freeze({lock:device.lock,logout:device.logout});
 }catch{if(device)await device.lock().catch(()=>{});clear('failed');throw Error('Messenger-Sitzung nicht verfügbar.')}
}
