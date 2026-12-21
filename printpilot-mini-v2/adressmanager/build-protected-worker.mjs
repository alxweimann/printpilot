import {buildPdfStudioAssets} from '../scripts/pdf-studio-assets.mjs';
// Bundle local browser artifacts as strings in a generated Worker entrypoint.
// No Cloudflare Static Assets router: it would lose ctx.access.
// The real protected Worker still receives every request and applies all gates.
import {readFile,readdir,writeFile} from 'node:fs/promises';
const root=new URL('./dist-protected/',import.meta.url),dir=new URL('adressmanager/',root);
const files=['index.html','AdressManager_InDesign.jsx'];
for(const name of await readdir(new URL('assets/',dir))){
 if(!/^[A-Za-z0-9_-]+\.(js|css)$/.test(name))throw Error('Unexpected artifact: '+name);
 files.push('assets/'+name);
}
if(!files.some(s=>s.endsWith('.js'))||!files.some(s=>s.endsWith('.css')))throw Error('Incomplete protected build');
const assets={};
for(const name of files)assets['/adressmanager/'+name]=await readFile(new URL(name,dir),'utf8');
if(!assets['/adressmanager/index.html'].includes('/adressmanager/assets/'))throw Error('Incorrect protected base');
const pdfAssets=await buildPdfStudioAssets();
const source="import worker from '../../src/test-worker-21.js';\nconst assets=Object.freeze("+JSON.stringify(assets)+");\nconst pdfAssets=Object.freeze("+JSON.stringify(pdfAssets)+");\nconst binding={async fetch(request){const path=new URL(request.url).pathname;return Object.hasOwn(assets,path)?new Response(assets[path]):new Response(null,{status:404})}};\nexport default {fetch(request,env,ctx){return worker.fetch(request,{...env,ADRESSMANAGER_ASSETS:binding,PDF_STUDIO_ASSETS:pdfAssets},ctx)},scheduled(event,env,ctx){return worker.scheduled(event,env,ctx)}};\n";
await writeFile(new URL('worker-entry.mjs',root),source);
console.log('Protected Worker entrypoint generated, '+files.length+' local assets; no static-assets router.');
