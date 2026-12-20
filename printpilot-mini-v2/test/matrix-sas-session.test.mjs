import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSasSession} from '../matrix/sas-session.mjs';
const me='@alice:matrix.test';
function fixture({incoming=false,otherUserId=me,otherDeviceId='B',phase=2}={}){
 let confirmed=0,mismatched=0,cancelled=0,signed=false,show=false,finish,fail;
 const done=new Promise((res,rej)=>{finish=res;fail=rej});
 const verifier={verify:()=>done,getShowSasCallbacks:()=>show?{sas:{decimal:[1234,2345,3456],emoji:Array.from({length:7},()=>['🐱','Cat'])},
 confirm:async()=>{confirmed++;show=false},mismatch:()=>{mismatched++;fail(Error('mismatch'))}}:null};
 const r={transactionId:'tx',isSelfVerification:otherUserId===me,otherUserId,otherDeviceId,initiatedByMe:!incoming,phase,pending:true,otherPartySupportsMethod:m=>m==='m.sas.v1',chosenMethod:'m.sas.v1',
 accept:async()=>{r.phase=3},startVerification:async()=>{r.phase=4;r.verifier=verifier;return verifier},cancel:async()=>{cancelled++;r.phase=5;r.pending=false;fail(Error('cancelled'))}};
 // A request can be cancelled before a verifier exists, without an unhandled fixture rejection.
 done.catch(()=>{});
 const crypto={getVerificationRequestsToDeviceInProgress:()=>[r],requestDeviceVerification:async()=>r,getDeviceVerificationStatus:async(u,d)=>({signedByOwner:d==='A'||signed})};
 const client={getCrypto:()=>crypto,getUserId:()=>me,getDeviceId:()=> 'A',getDevices:async()=>({devices:[{device_id:'A'},{device_id:'B'}]})};
 return {s:makeSasSession(client),r,verifier,show:()=>{show=true},complete:()=>{r.phase=6;r.pending=false;finish()},trust:()=>{signed=true},counts:()=>({confirmed,mismatched,cancelled})};
}
test('outgoing SAS has separate request, start, comparison, confirmation and verified trust stages',async()=>{
 const x=fixture();await x.s.request('B');assert.equal((await x.s.state()).stage,'waiting');
 await assert.rejects(x.s.confirm());await assert.rejects(x.s.start());
 x.r.phase=3;assert.equal((await x.s.state()).stage,'start');await x.s.start();
 x.show();assert.deepEqual((await x.s.state()).decimal,[1234,2345,3456]);assert.equal(x.counts().confirmed,0);
 await x.s.confirm();assert.equal((await x.s.state()).stage,'waitingForPeer');await assert.rejects(x.s.confirm());
 x.complete();assert.equal((await x.s.state()).stage,'waitingForTrust');x.trust();
 assert.equal((await x.s.state()).stage,'verified');await x.s.cancel();assert.equal(await x.s.state(),null);
});
test('incoming SAS must be selected and accepted; mismatching codes never confirm',async()=>{
 const x=fixture({incoming:true});assert.deepEqual(await x.s.list(),[{id:'tx',deviceId:'B',incoming:true}]);assert.equal(await x.s.state(),null);
 await x.s.select('tx');assert.equal((await x.s.state()).stage,'accept');await x.s.accept();assert.equal((await x.s.state()).stage,'waiting');
 x.r.phase=4;x.r.verifier=x.verifier;x.show();assert.equal((await x.s.state()).stage,'compare');await x.s.mismatch();
 assert.equal((await x.s.state()).stage,'cancelled');assert.equal(x.counts().confirmed,0);assert.equal(x.counts().mismatched,1);
});
test('external peer and own device never enter the verification list',async()=>{
 for(const data of [{otherUserId:'@outside:matrix.test'},{otherDeviceId:'A'}]){
  const x=fixture(data);assert.deepEqual(await x.s.list(),[]);await assert.rejects(x.s.select('tx'));
 }
});
test('cancel is safe before and during comparison; unsupported method is rejected',async()=>{
 const x=fixture();await x.s.request('B');await x.s.cancel();assert.equal(x.counts().cancelled,1);await assert.rejects(x.s.confirm());
 const y=fixture({incoming:true});await y.s.select('tx');await y.s.accept();y.r.phase=4;y.r.chosenMethod='m.reciprocate.v1';
 await assert.rejects(y.s.state());assert.equal(y.counts().cancelled,1);assert.equal(await y.s.state(),null);
});

import {mountSecurityView} from '../matrix/security-view.mjs';
test('security dialog renders genuine SAS then requires button press, and clears code on close',async()=>{
 class Node{
  constructor(){this.children=[];this.textContent='';this.open=false}
  append(...n){this.children.push(...n)}
  replaceChildren(...n){this.children=n}
  showModal(){this.open=true}
  close(){this.open=false}
 }
 const doc={createElement:()=>new Node()},dialog=new Node();let confirmed=0,cancelled=0;
 let step={stage:'compare',deviceId:'B',decimal:[1111,2222,3333]};
 const session={status:async()=>({ready:true,signed:true}),devices:async()=>[{id:'B',name:'Phone'}],
  verification:{state:async()=>step,list:async()=>[],confirm:async()=>{confirmed++;step={stage:'waitingForPeer',deviceId:'B'}},cancel:async()=>{cancelled++}}};
 const ui=mountSecurityView(doc,dialog,session);
 try{
  await ui.open();assert.match(JSON.stringify(dialog.children),/1111 – 2222 – 3333/);
  assert.equal(confirmed,0);await dialog.children.find(n=>n.textContent==='Codes stimmen überein').onclick();
  assert.equal(confirmed,1);assert.doesNotMatch(JSON.stringify(dialog.children),/1111/);
  ui.close();assert.equal(dialog.children.length,0);assert.equal(cancelled,1);
 }finally{ui.dispose()}
});
test('outgoing request without an initial peer stays bound to explicitly selected target',async()=>{
 const x=fixture();x.r.otherDeviceId=undefined;await x.s.request('B');assert.equal((await x.s.state()).stage,'waiting');
 x.r.otherDeviceId='C';x.r.phase=3;await assert.rejects(x.s.state());assert.equal(x.counts().cancelled,1);
 const y=fixture();y.r.otherDeviceId=undefined;await y.s.request('B');y.r.otherDeviceId='B';y.r.phase=3;assert.equal((await y.s.state()).stage,'start');await y.s.cancel();
});
