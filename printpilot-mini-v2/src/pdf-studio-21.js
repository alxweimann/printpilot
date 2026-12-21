// Access, account status, global module switch and grants are checked in test-worker-21.
const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff',
 'referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow'};
function error(status,message){
 return Response.json({error:message},{status,headers});
}
export async function servePdfStudio(request,env,user){
 const {pathname,search}=new URL(request.url);
 if(request.method!=='GET'||search)return error(405,'Nur Abruf der Oberfläche erlaubt');
 if(pathname==='/api/v2/pdf-studio/access'){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('pp21-studio:'+user.email));
  const workspace=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  return Response.json({allowed:true,workspace},{headers});
 }
 if(pathname==='/pdf-studio')return new Response(null,{status:302,headers:{...headers,location:'/pdf-studio/'}});
 const index=pathname==='/pdf-studio/'||pathname==='/pdf-studio/index.html';
 if(!index&&!/^\/pdf-studio\/[a-z_0-9-]+\.(?:js|mjs|css)$/.test(pathname))return error(404,'Datei nicht verfügbar');
 const path=index?'/pdf-studio/index.html':pathname;
 const assets=env.PDF_STUDIO_ASSETS;
 if(!assets)return error(503,'PDF Studio ist noch nicht bereitgestellt.');
 if(!Object.hasOwn(assets,path))return error(404,'Datei nicht verfügbar');
 const type=index?'text/html':path.endsWith('.css')?'text/css':'text/javascript';
 return new Response(assets[path],{headers:{...headers,'content-type':type+'; charset=utf-8',
  'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' http://127.0.0.1:8766; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
  'permissions-policy':'camera=(), microphone=(), geolocation=(), payment=()'}});
}
