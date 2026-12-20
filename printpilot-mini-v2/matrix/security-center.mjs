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
 return Object.freeze({status,devices});
}
