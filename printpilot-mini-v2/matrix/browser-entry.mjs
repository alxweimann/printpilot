import {makeBrowserMatrixBroker,readMatrixLoginCallback} from './broker-browser.mjs';
import {mountBrowserMatrixMessenger} from './browser-messenger.mjs';
import {matrixSsoFallback} from './sso-uia.mjs';
const status=document.getElementById('listError'),start=document.getElementById('matrixStart'),reset=document.getElementById('matrixReset');
const homeserver=document.querySelector('meta[name=matrix-homeserver]')?.content;
const broker=makeBrowserMatrixBroker({homeserver});
let callback=readMatrixLoginCallback(location,history);
start.onclick=async()=>{start.disabled=true;try{const r=await broker.begin();if(!r.allowed)throw Error();location.assign(r.ssoUrl)}catch{status.textContent='Anmeldung kann nicht bestätigt werden. Bitte Rechte und Gerätefreigabe prüfen.';start.disabled=false}};
reset.onclick=async()=>{reset.disabled=true;try{const r=await broker.resetDevice();status.textContent=r.allowed?'Gerätebindung entfernt. Du kannst dich neu anmelden.':'Gerät ist noch aktiv oder Sperre nicht bestätigt.'}catch{status.textContent='Verbindung nicht bestätigt.'}finally{reset.disabled=false}};
if(callback){
 start.disabled=reset.disabled=true;
 try{
  const result=await broker.exchange(callback);callback=null;
  if(!result.allowed)throw Error();
  history.replaceState(null,'','/messenger');
  let once=result;
  await mountBrowserMatrixMessenger(document,{homeserver,authUpload:matrixSsoFallback(homeserver),issueGrant:async()=>{const r=once;once=null;return r},authorize:broker.authorize,confirmStore:broker.confirmStore,retireDevice:broker.retireDevice,onClosed:()=>{start.disabled=reset.disabled=false}});
 }catch{callback=null;status.textContent='Anmeldung nicht bestätigt. Bitte erneut anmelden.';start.disabled=reset.disabled=false}
}
