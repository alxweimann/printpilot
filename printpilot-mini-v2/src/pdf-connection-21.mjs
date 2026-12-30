const local='http://127.0.0.1:8766';
const lifetime=new AbortController();
let identity,session;
async function check(){
 try{
  const response=await fetch('/api/v2/pdf-studio/access',{cache:'no-store',redirect:'error',credentials:'same-origin',signal:lifetime.signal});
  if(!response.ok)throw Error();
  const data=await response.json();
  if(data.allowed!==true||!/^[a-f0-9]{64}$/.test(data.workspace)||(identity&&identity!==data.workspace))throw Error();
  identity=data.workspace;
 }catch{
  session=null;
  lifetime.abort();
  document.body.replaceChildren('PDF Studio gesperrt. Bitte PrintPilot erneut öffnen.');
  location.replace('/');
  throw Error('Freigabe konnte nicht bestätigt werden.');
 }
}
await check();
const verify=()=>check().catch(()=>{});
setInterval(verify,30000);
for(const event of ['focus','pageshow'])addEventListener(event,verify);
const prefix='pdfstudio:'+identity+':';
export const studioStorage={
 getItem:key=>localStorage.getItem(prefix+key),
 setItem:(key,value)=>localStorage.setItem(prefix+key,value),
 removeItem:key=>localStorage.removeItem(prefix+key)
};
async function request(path,options,code){
 const url=new URL(path,local);
 if(url.origin!==local||!url.pathname.startsWith('/api/')||url.username||url.password)throw Error('Ungültiger Dienstpfad');
 await check();
 const headers=new Headers({'X-PrintPilot-Workspace':identity,'X-PrintPilot-Session':code});
 const type=new Headers(options.headers).get('Content-Type');
 if(type)headers.set('Content-Type',type);
 return fetch(url,{headers,method:options.method,body:options.body,credentials:'omit',cache:'no-store',redirect:'error',
   referrerPolicy:'no-referrer',signal:options.signal?AbortSignal.any([options.signal,lifetime.signal]):lifetime.signal});
}
const byId=id=>document.getElementById(id);
const dialog=byId('ppPair'),button=byId('ppConnect'),input=byId('ppCode'),status=byId('ppStatus');
dialog.addEventListener('cancel',e=>e.preventDefault());
input.addEventListener('keydown',e=>{if(e.key==='Enter')button.click()});
function pair(){
 dialog.showModal();
 return new Promise(resolve=>{
  button.onclick=async()=>{
   const code=input.value.trim().toLowerCase();
   if(!/^[a-f0-9]{16}$/.test(code)){status.textContent='Bitte den 16-stelligen Code eingeben.';return}
   button.disabled=true;
   status.textContent='Verbinde …';
   try{
    const r=await request('/api/connection',{signal:AbortSignal.timeout(15000)},code);
    const pairInfo=r.ok?await r.json():{};
    if(!pairInfo.connected){status.textContent='Code oder Konto prüfen. Bei Kontowechsel den Dienst neu starten.';return}
    document.documentElement.dataset.trim=pairInfo.trim?'yes':'no';
    document.documentElement.dataset.geometry=pairInfo.geometry?'yes':'no';
    session=code;
    input.value='';
    status.textContent='';
    dialog.close();
    button.onclick=null;
    resolve();
   }catch{status.textContent='Dienst nicht erreichbar. Startfenster und lokalen Browserzugriff prüfen.'}
   finally{button.disabled=false}
  };
 });
}
export async function studioFetch(path,options={}){
 if(!session)throw Error('Bitte PDF-Dienst verbinden.');
 try{
  const r=await request(path,options,session);
  if(r.status!==403)return r;
 }catch(error){
  if(options.signal?.aborted||lifetime.signal.aborted)throw error;
 }
 session=null;
 if(!dialog.open)pair();
 throw Error('Verbindung unterbrochen. Bitte neu verbinden und Vorgang prüfen.');
}
await pair();
