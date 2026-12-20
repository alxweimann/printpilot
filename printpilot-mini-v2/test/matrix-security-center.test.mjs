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
