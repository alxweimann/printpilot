// Device-side security center foundation. No secrets or access tokens exposed.
export function makeSecurityCenter(client) {
 const crypto=client.getCrypto();
 const userId=client.getUserId(), deviceId=client.getDeviceId();
 if(!crypto||!userId||!deviceId) throw Error('Matrix session unavailable');
 async function status(){
  const [verification,crossSigning,secretStorage]=await Promise.all([
   crypto.getDeviceVerificationStatus(userId,deviceId),
   crypto.isCrossSigningReady(),crypto.isSecretStorageReady()
  ]);
  const signed=verification?.signedByOwner===true&&!verification?.blocked;
  return {deviceId,signed,crossSigning:crossSigning===true,secretStorage:secretStorage===true,
   ready:signed&&crossSigning===true&&secretStorage===true};
 }
 async function devices(){
  const response=await client.getDevices();
  if(!Array.isArray(response?.devices))throw Error('Device inventory unavailable');
  return Promise.all(response.devices.map(async d=>{
   const verification=await crypto.getDeviceVerificationStatus(userId,d.device_id);
   return {id:d.device_id,name:d.display_name||d.device_id,current:d.device_id===deviceId,
    signed:verification?.signedByOwner===true&&!verification?.blocked,
    blocked:verification?.blocked===true};
  }));
 }
 async function removeDevice(target,{confirmed=false,auth}={}){
  if(confirmed!==true||typeof target!=='string'||!target||target===deviceId)
   throw Error('Explicit confirmation and another device required');
  if(!(await status()).ready)throw Error('Trusted source device required');
  if(!(await devices()).some(d=>d.id===target))throw Error('Unknown device');
  // Matrix handles interactive authentication; caller must handle challenges.
  // Never retain auth credentials or claim previously downloaded keys are erased.
  await client.deleteDevice(target,auth);
  if((await devices()).some(d=>d.id===target))throw Error('Device removal not confirmed');
  return {removed:true,id:target};
 }
 return Object.freeze({status,devices,removeDevice});
}
