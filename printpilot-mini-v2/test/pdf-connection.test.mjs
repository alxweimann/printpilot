import test from 'node:test';
import assert from 'node:assert/strict';

test('local pairing, no PDF or session sent to Worker, block open tab on revocation',async t=>{
 const nodes={},calls=[];
 let granted=true,redirect,periodic;
 const fake={
  addEventListener(){},setInterval(fn){periodic=fn},
  document:{documentElement:{dataset:{}},getElementById(id){return nodes[id]??={addEventListener(){},showModal(){this.open=true},close(){this.open=false}}},body:{replaceChildren(){}}},
  location:{replace(path){redirect=path}},
  async fetch(url,options){
   if(url==='/api/v2/pdf-studio/access'){
    assert.equal(options.body,undefined);
    assert.equal(options.headers,undefined);
    return Response.json({allowed:granted,workspace:'a'.repeat(64)});
   }
   assert.equal(url.origin,'http://127.0.0.1:8766');
   assert.equal(options.headers.get('X-PrintPilot-Session'),'b'.repeat(16));
   assert.equal(options.credentials,'omit');
   assert.equal(options.redirect,'error');
   calls.push([url.pathname,options.body]);
   return Response.json({connected:true});
  }
 };
 for(const [key,value] of Object.entries(fake)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key]});
  globalThis[key]=value;
 }
 const pending=import('../src/pdf-connection-21.mjs');
 for(let i=0;i<100&&!nodes.ppConnect?.onclick;i++)await new Promise(r=>setTimeout(r,5));
 nodes.ppCode.value='b'.repeat(16);
 await nodes.ppConnect.onclick();
 const {studioFetch}=await pending;
 assert.equal(nodes.ppPair.open,false);
 assert.equal(document.documentElement.dataset.geometry,'no');
 await studioFetch('/api/inspect?profile=digital',{method:'POST',body:'PDF'});
 assert.deepEqual(calls,[['/api/connection',undefined],['/api/inspect','PDF']]);
 granted=false;
 await periodic();
 assert.equal(redirect,'/');
 await assert.rejects(studioFetch('/api/inspect',{method:'POST',body:'more'}));
 assert.equal(calls.length,2);
});
