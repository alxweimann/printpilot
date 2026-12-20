import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeVerificationFlow} from '../matrix/verification-flow.mjs';
function fixture(){
 let confirmed=0,resolve;
 const done=new Promise(r=>{resolve=r});
 const verifier={verify:()=>done,getShowSasCallbacks:()=>({sas:{decimal:[1234,2345,3456]},confirm:async()=>{confirmed++;resolve()},mismatch:()=>resolve()}),getReciprocateQrCodeCallbacks:()=>null};
 const request={isSelfVerification:true,otherUserId:'@a:local',otherDeviceId:'B',pending:true,otherPartySupportsMethod:m=>m==='m.sas.v1',startVerification:async()=>verifier,generateQRCode:async()=>new Uint8ClampedArray([1]),cancel:async()=>{request.pending=false;resolve()}};
 return {request,confirmed:()=>confirmed};
}
test('rejects unexpected peer',()=>{const {request}=fixture();assert.throws(()=>makeVerificationFlow(request,'@a:local','C'))});
test('SAS requires explicit confirmation',async()=>{const f=fixture(),flow=makeVerificationFlow(f.request,'@a:local','B');const session=await flow.startSas();assert.deepEqual(session.sas().decimal,[1234,2345,3456]);assert.equal(f.confirmed(),0);await session.confirmSas();await session.completion;assert.equal(f.confirmed(),1)});
test('cancel closes flow and QR requires binary data',async()=>{const {request}=fixture(),flow=makeVerificationFlow(request,'@a:local','B');await assert.rejects(flow.scanQr('invalid'));assert.deepEqual(await flow.generateQr(),new Uint8ClampedArray([1]));await flow.cancel();await assert.rejects(flow.startSas())});
