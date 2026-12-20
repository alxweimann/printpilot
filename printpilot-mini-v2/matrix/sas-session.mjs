// Device-local SAS orchestration. SDK owns cryptography and trust decisions.
import {makeDeviceVerification} from './device-verification.mjs';
import {makeVerificationFlow} from './verification-flow.mjs';
export function makeSasSession(client){
 const crypto=client.getCrypto(),me=client.getUserId(),own=client.getDeviceId();
 const devices=makeDeviceVerification(client);
 let selected=null,target=null,flow=null,challenge=null,outcome=null,confirmed=false,busy=false,epoch=0;
 const baseValid=r=>r?.isSelfVerification&&r.otherUserId===me&&!r.roomId&&r.transactionId&&r.pending;
 const valid=r=>baseValid(r)&&r.otherDeviceId&&r.otherDeviceId!==own;
 const requests=()=>crypto.getVerificationRequestsToDeviceInProgress(me).filter(valid);
 async function exclusive(fn){if(busy)throw Error('Verification action pending');busy=true;try{return await fn()}finally{busy=false}}
 function choose(r,expected=r.otherDeviceId){
  // Rust SDK leaves otherDeviceId unset on some outgoing requests until Ready.
  // Bind to the explicitly selected target from requestDeviceVerification.
  if(selected||!baseValid(r)||!expected||expected===own||(r.otherDeviceId&&r.otherDeviceId!==expected)||(!r.otherDeviceId&&!r.initiatedByMe))throw Error('Invalid verification request');
  selected=r;target=expected;flow=r.otherDeviceId?makeVerificationFlow(r,me,target):null;outcome=null;confirmed=false;epoch++;
 }
 async function ensurePeer(){
  if(!selected)return;
  if(selected.otherDeviceId&&selected.otherDeviceId!==target){await cancel();throw Error('Unexpected verification peer')}
  if(!flow&&selected.otherDeviceId===target&&selected.pending)flow=makeVerificationFlow(selected,me,target);
 }
 function attach(c){
  challenge=c;const token=epoch;
  c.completion.then(()=>{if(token===epoch)outcome='completed'},()=>{if(token===epoch)outcome='cancelled'});
 }
 async function cancel(){const f=flow,r=selected,pending=r?.pending;epoch++;selected=target=flow=challenge=null;outcome=null;confirmed=false;if(pending){if(f)await f.cancel();else await r.cancel()}}
 return Object.freeze({
  async list(){return requests().map(r=>({id:r.transactionId,deviceId:r.otherDeviceId,incoming:!r.initiatedByMe}))},
  async request(deviceId){return exclusive(async()=>{
   if(selected)throw Error('Verification already selected');
   const token=epoch,r=await devices.request(deviceId);
   if(token!==epoch){await r.cancel();throw Error('Verification closed')}
   try{choose(r,deviceId)}catch(e){if(r?.pending)await r.cancel();throw e}
  })},
  async select(id){return exclusive(async()=>{
   const r=requests().find(r=>r.transactionId===id);if(!r)throw Error('Unknown verification request');choose(r);
  })},
  async state(){return exclusive(async()=>{
   if(!selected)return null;
   await ensurePeer();
   if(outcome==='cancelled'||selected.phase===5)return {stage:'cancelled',deviceId:target};
   if(outcome==='completed'||selected.phase===6){
    if(!confirmed)return {stage:'cancelled',deviceId:target};
    const signed=await devices.isVerified(target)&&await devices.isVerified(own);
    return {stage:signed?'verified':'waitingForTrust',deviceId:target};
   }
   if(!selected.pending)return {stage:'cancelled',deviceId:target};
   if(selected.phase===4&&!challenge){
    if(!flow){await cancel();throw Error('Unbound verification peer')}
    if(selected.chosenMethod!=='m.sas.v1'){await cancel();throw Error('Unsupported verification method')}
    attach(flow.follow());
   }
   const sas=challenge?.sas(),deviceId=target;
   if(confirmed)return {stage:'waitingForPeer',deviceId};
   if(sas&&(sas.decimal?.length===3||sas.emoji?.length===7))return {stage:'compare',deviceId,decimal:sas.decimal,emoji:sas.emoji};
   if(selected.phase===2&&!selected.initiatedByMe&&!selected.accepting)return {stage:'accept',deviceId};
   if(selected.phase===3&&selected.initiatedByMe&&flow&&selected.otherPartySupportsMethod('m.sas.v1'))return {stage:'start',deviceId};
   return {stage:'waiting',deviceId};
  })},
  async accept(){return exclusive(async()=>{await ensurePeer();if(!flow||selected?.phase!==2||selected.initiatedByMe)throw Error('No incoming request');await flow.accept()})},
  async start(){return exclusive(async()=>{await ensurePeer();if(!flow||selected?.phase!==3||!selected.initiatedByMe||challenge)throw Error('SAS not ready');const token=epoch,f=flow,c=await f.startSas();if(token!==epoch){c.completion.catch(()=>{});await f.cancel();return}attach(c)})},
  async confirm(){return exclusive(async()=>{const sas=challenge?.sas();if(confirmed||!(sas?.decimal?.length===3||sas?.emoji?.length===7))throw Error('No comparison available');confirmed=true;await challenge.confirmSas()})},
  async mismatch(){return exclusive(async()=>{if(confirmed||!challenge?.sas())throw Error('No comparison available');challenge.mismatch();outcome='cancelled'})},
  cancel
 });
}
