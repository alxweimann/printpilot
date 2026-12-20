// SDK-owned verification protocol. No manual trust override.
export function makeDeviceVerification(client) {
 const crypto=client.getCrypto(), userId=client.getUserId(), own=client.getDeviceId();
 if(!crypto||!userId||!own)throw Error('Matrix session unavailable');
 async function request(deviceId){
  if(typeof deviceId!=='string'||!deviceId||deviceId===own)throw Error('Invalid target device');
  const current=await crypto.getDeviceVerificationStatus(userId,own);
  if(!current?.signedByOwner||current.blocked)throw Error('Trusted source device required');
  const response=await client.getDevices();
  if(!response?.devices?.some(d=>d.device_id===deviceId))throw Error('Unknown device');
  return crypto.requestDeviceVerification(userId,deviceId);
 }
 async function isVerified(deviceId){
  const s=await crypto.getDeviceVerificationStatus(userId,deviceId);
  return s?.signedByOwner===true&&!s?.blocked;
 }
 return Object.freeze({request,isVerified});
}
