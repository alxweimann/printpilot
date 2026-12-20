// Only called by the protected 2.1 Worker AFTER its Access identity,
// global/per-account grants and role checks. Never exposed by public preview.
const h={'cache-control':'no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow','referrer-policy':'no-referrer'};
const error=(status,message)=>new Response(JSON.stringify({error:message}),{status,headers:{...h,'content-type':'application/json; charset=utf-8'}});
const locked=()=>new Response('<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>AdressManager gesperrt</title></head><body style="font:16px system-ui;background:#141a25;color:#e7edf7;padding:32px"><h1>AdressManager gesperrt</h1><p>Die Sitzung wurde beendet. Bitte erneut öffnen und anmelden.</p><a style="color:#a9c5e0" href="/">Zurück zu PrintPilot</a></body></html>',{headers:{...h,'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
export async function serveAdressManager(request,env){
 const url=new URL(request.url),path=url.pathname;
 if(request.method!=='GET'||url.search)return error(405,'Nur lokale Datenverarbeitung und GET erlaubt');
 if(path==='/api/v2/adressmanager/access')return new Response(JSON.stringify({allowed:true}),{headers:{...h,'content-type':'application/json; charset=utf-8'}});
 if(path==='/adressmanager/locked')return locked();
 if(path==='/adressmanager')return new Response(null,{status:302,headers:{...h,location:'/adressmanager/'}});
 // Hashed Vite bundles, one JSX helper, and index only; no generic
 // file service or fallback. Do not expose source maps or test fixtures.
 const isIndex=path==='/adressmanager/'||path==='/adressmanager/index.html';
 const isScript=path==='/adressmanager/AdressManager_InDesign.jsx';
 const staticFile=/^\/adressmanager\/assets\/[A-Za-z0-9_-]+\.(?:js|css)$/.test(path);
 if(!isIndex&&!isScript&&!staticFile)return error(404,'Datei nicht verfügbar');
 if(!env.ADRESSMANAGER_ASSETS||typeof env.ADRESSMANAGER_ASSETS.fetch!=='function')return error(503,'AdressManager-Testbuild noch nicht eingerichtet');
 const assetURL=new URL(isIndex?'/adressmanager/index.html':path,url.origin);
 // Construct a clean request; do not pass account identity, cookies or headers.
 const asset=await env.ADRESSMANAGER_ASSETS.fetch(new Request(assetURL,{method:'GET'}));
 if(!asset.ok)return error(404,'Datei nicht verfügbar');
 const type=isIndex?'text/html; charset=utf-8':isScript?'application/octet-stream':path.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8';
 const headers={...h,'content-type':type};
 if(isScript)headers['content-disposition']='attachment; filename="AdressManager_InDesign.jsx"';
 if(isIndex){
  // The only allowed fetch is the same-origin, read-only entitlement probe.
  // Local customer files and outputs are never sent to any server.
  headers['content-security-policy']="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src "+url.origin+"/api/v2/adressmanager/access; font-src 'self'; object-src 'none'; worker-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
  headers['permissions-policy']='camera=(), microphone=(), geolocation=(), payment=()';
 }
 return new Response(asset.body,{status:200,headers});
}
