// Real headless Chromium, actual WASM/IndexedDB, disposable loopback Synapse.
// Route interception maps test-only https origins to the local process, not
// to the internet. The native one-time token substitutes only the real IdP.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {makeMatrixTestRuntime} from './test-runtime.mjs';
import {makeMatrixBrokerHttp} from './broker-http.mjs';
import {makeMatrixAdminHttp} from './admin-http.mjs';
import {marker} from './authorization-db.mjs';
const require=createRequire(import.meta.url);
export async function testBrowser({base,broker,db,service,config,email,state,loginToken,onRevocation}){
 const {chromium}=require('playwright');
 const browser=await chromium.launch({headless:true,...(process.env.PP_CHROMIUM_PATH?{executablePath:process.env.PP_CHROMIUM_PATH}:{})});
 const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
 const page=await context.newPage();
 const identity={access:{getIdentity:async()=>({email,user_uuid:'fictional-immutable-subject'})}};
 const http=makeMatrixBrokerHttp(broker,config.appOrigin,{lifecycle:service});
 const runtime=makeMatrixTestRuntime({PRINTPILOT_TEST_ENV:marker,MATRIX_TEST_ENABLE:marker,MATRIX_TEST_IDP_SUBJECT_CONFIRMED:marker,DB:db,MATRIX_ASSETS:{fetch:async()=>new Response(null,{status:404})},MATRIX_ADMIN_TOKEN:'unused-test-only',MATRIX_HOMESERVER:config.homeserver,MATRIX_SERVER_NAME:config.serverName,MATRIX_SSO_PROVIDER:config.provider},config.appOrigin);
 const fulfill=async(route,response)=>route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 try{
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   try{
    if(u.origin===config.appOrigin){
     if(u.pathname.startsWith('/api/matrix/')){
      const h=await req.allHeaders();
      // Playwright routing sometimes omits cookies from the basic headers.
      if(!h.cookie){const cs=await context.cookies(config.appOrigin);h.cookie=cs.map(c=>c.name+'='+c.value).join('; ')}
      return fulfill(route,await http(new Request(req.url(),{method:req.method(),headers:h,body:req.postDataBuffer()??undefined}),identity));
     }
     if(u.pathname==='/messenger'||u.pathname==='/matrix-login')return fulfill(route,runtime.shell());
     if(u.pathname==='/matrix-assets/app.js'||u.pathname==='/matrix-assets/pkg/matrix_sdk_crypto_wasm_bg.wasm'){
      const data=await readFile(new URL('./dist'+u.pathname,import.meta.url));
      return route.fulfill({status:200,contentType:u.pathname.endsWith('.wasm')?'application/wasm':'text/javascript',body:data});
     }
     if(u.pathname==='/settings/messenger')return route.fulfill({status:200,contentType:'text/html',body:runtime.adminHtml()});
     if(u.pathname==='/api/v2/test/matrix'){
      const httpAdmin=makeMatrixAdminHttp(service,config.appOrigin,db);
      return fulfill(route,await httpAdmin(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()??undefined}),{email:'owner@example.test',superadmin:true}));
     }
    }
    if(u.origin===config.homeserver&&u.pathname.startsWith('/_matrix/')){
     const cors={'access-control-allow-origin':config.appOrigin,'access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS','access-control-allow-headers':'authorization,content-type,accept','access-control-expose-headers':'content-type'};
     if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
     const h=await req.allHeaders();delete h.host;delete h['content-length'];
     const r=await fetch(base+u.pathname+u.search,{method:req.method(),headers:h,body:req.postDataBuffer()??undefined,redirect:'manual'});
     return route.fulfill({status:r.status,headers:{...cors,'content-type':r.headers.get('content-type')||'application/json'},body:Buffer.from(await r.arrayBuffer())});
    }
    return route.abort();
   }catch{return route.abort()}
  });
  const errors=[];page.on('pageerror',e=>errors.push(e.name));
  const cb=new URL('/matrix-login',config.appOrigin);cb.searchParams.set('state',state);cb.searchParams.set('loginToken',loginToken);
  await page.goto(cb.href,{waitUntil:'domcontentloaded'});
  await page.getByRole('dialog',{name:'Gerät schützen'}).waitFor({timeout:30000});
  assert.ok(!page.url().includes('loginToken'));
  const pass='Isolated test passphrase 2026';
  await page.getByLabel('Geräte-Passphrase',{exact:true}).fill(pass);
  await page.getByLabel('Passphrase wiederholen').fill(pass);
  await page.getByRole('button',{name:'Gerät schützen',exact:true}).click();
  await page.waitForFunction(()=>!document.getElementById('matrixLock').disabled,{timeout:45000});
  const encryptedStore=await page.evaluate(async()=> (await indexedDB.databases()).map(x=>x.name).some(x=>x?.endsWith('::matrix-sdk-crypto')));
  assert.equal(encryptedStore,true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  const scope=await context.cookies(config.appOrigin);assert.ok(scope.some(c=>c.name==='__Host-pp-matrix-binding'&&c.httpOnly&&c.secure));
  const bindingId=scope.find(c=>c.name==='__Host-pp-matrix-binding').value;
  await page.getByRole('button',{name:'Geräte & Sicherheit'}).click();
  // The actual security panel must exist on the narrow viewport.
  assert.ok(await page.getByText('Geräte & Sicherheit',{exact:false}).first().isVisible());
  await onRevocation(bindingId);
  await page.waitForFunction(()=>document.getElementById('matrixLock').disabled,{timeout:35000});
  assert.equal(await page.locator('#newChat').isDisabled(),true);
  await page.goto(config.appOrigin+'/settings/messenger');
  await page.getByRole('heading',{name:'Messenger-Verwaltung'}).waitFor();
  await page.getByText(email,{exact:false}).first().waitFor();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
  assert.equal(overflow,false);assert.deepEqual(errors,[]);
  console.log('PASS: real Chromium mobile viewport, native WASM/IndexedDB, protected login callback, HttpOnly cookie, remote access stop and SUPERADMIN device screen.');
 }finally{await context.close();await browser.close()}
}
