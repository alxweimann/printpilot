// Matrix UIA fallback for SSO accounts. No password collection or fake auth.
// Only the session is retried after the homeserver's explicit confirmation.
export function matrixSsoFallback(homeserver,doc=globalThis.document){
 const base=new URL(homeserver);if(base.protocol!=='https:'||base.origin!==homeserver)throw Error('Invalid Matrix origin');
 return async makeRequest=>{
  try{return await makeRequest(null)}catch(e){
   const data=e?.data;
   if(e?.httpStatus!==401||typeof data?.session!=='string'||!data.session||data.session.length>512||!Array.isArray(data.flows)||!data.flows.some(f=>Array.isArray(f.stages)&&f.stages.length===1&&f.stages[0]==='m.login.sso'))throw Error('SSO-Bestätigung nicht verfügbar');
   const url=new URL('/_matrix/client/v3/auth/m.login.sso/fallback/web',base);url.searchParams.set('session',data.session);
   const confirmed=await new Promise(resolve=>{
    const d=doc.createElement('dialog'),title=doc.createElement('h2'),p=doc.createElement('p'),a=doc.createElement('a'),ok=doc.createElement('button'),cancel=doc.createElement('button');
    title.textContent='Identität bestätigen';p.textContent='Bestätige die Einrichtung beim Anmeldedienst im neuen Tab und kehre danach hierher zurück.';
    a.textContent='Anmeldedienst öffnen';a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';
    ok.textContent='Bestätigung abgeschlossen';cancel.textContent='Abbrechen';ok.className=cancel.className='btn';ok.type=cancel.type='button';
    let finished=false;function finish(v){if(finished)return;finished=true;d.close();d.remove();resolve(v)}
    ok.onclick=()=>finish(true);cancel.onclick=()=>finish(false);d.oncancel=ev=>{ev.preventDefault();finish(false)};d.onclose=()=>finish(false);
    d.setAttribute('aria-label',title.textContent);d.append(title,p,a,ok,cancel);doc.body.append(d);d.showModal();
   });
   if(!confirmed)throw Error('SSO-Bestätigung abgebrochen');
   return makeRequest({session:data.session});
  }
 };
}
