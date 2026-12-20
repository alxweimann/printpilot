import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeSecurityCenter} from '../matrix/security-center.mjs';
function fixture({signed=true,blocked=false,cross=true,storage=true}={}){
 const crypto={
  getDeviceVerificationStatus:async(u,d)=>d==='A'?{signedByOwner:signed,blocked}:undefined,
  isCrossSigningReady:async()=>cross,isSecretStorageReady:async()=>storage
 };
 return makeSecurityCenter({getCrypto:()=>crypto,getUserId:()=> '@test:local',getDeviceId:()=> 'A',
 getDevices:async()=>({devices:[{device_id:'A',display_name:'Workstation'},{device_id:'B'}]})});
}
test('ready only with signed device and initialized keys',async()=>{
 assert.equal((await fixture().status()).ready,true);
 for(const options of [{signed:false},{blocked:true},{cross:false},{storage:false}])
  assert.equal((await fixture(options).status()).ready,false);
});
test('unknown device is not trusted',async()=>{
 const devices=await fixture().devices();
 assert.deepEqual(devices,[{id:'A',name:'Workstation',current:true,signed:true,blocked:false},
 {id:'B',name:'B',current:false,signed:false,blocked:false}]);
});

function removalFixture({signed=true,fail=false,retain=false}={}){
 let ids=['A','B'],calls=0;
 const center=makeSecurityCenter({
  getUserId:()=> '@test:local',getDeviceId:()=> 'A',
  getCrypto:()=>({getDeviceVerificationStatus:async()=>({signedByOwner:signed}),isCrossSigningReady:async()=>true,isSecretStorageReady:async()=>true}),
  getDevices:async()=>({devices:ids.map(device_id=>({device_id}))}),
  deleteDevice:async(id)=>{calls++;if(fail)throw Error('Authentication required');if(!retain)ids=ids.filter(x=>x!==id)}
 });
 return {center,calls:()=>calls};
}
test('device removal rejects self, unknown, unconfirmed and untrusted requests',async()=>{
 const f=removalFixture();
 await assert.rejects(f.center.removeDevice('A',{confirmed:true}));
 await assert.rejects(f.center.removeDevice('X',{confirmed:true}));
 await assert.rejects(f.center.removeDevice('B'));
 assert.equal(f.calls(),0);
 const u=removalFixture({signed:false});
 await assert.rejects(u.center.removeDevice('B',{confirmed:true}));
 assert.equal(u.calls(),0);
});
test('device removal requires server success and verified inventory',async()=>{
 const f=removalFixture();
 assert.deepEqual(await f.center.removeDevice('B',{confirmed:true}),{removed:true,id:'B'});
 assert.equal(f.calls(),1);
 for(const options of [{fail:true},{retain:true}]){
  await assert.rejects(removalFixture(options).center.removeDevice('B',{confirmed:true}));
 }
});
