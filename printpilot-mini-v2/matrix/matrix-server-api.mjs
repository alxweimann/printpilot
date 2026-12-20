// Server-only Matrix API boundary. No administrator impersonation login.
// Admin credentials are supplied ONLY to the separate revocation adapter.
import {validMatrixId} from './authorization-db.mjs';
function origin(value,testOnlyLoopback){
 const u=new URL(value);
 if(u.origin!==value||!(u.protocol==='https:'||testOnlyLoopback===true&&u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.port))throw Error('Invalid Matrix origin');
 return u.origin;
}
function transport(homeserver,testOnlyLoopback,fetcher){
 const base=origin(homeserver,testOnlyLoopback);
 return async(path,{method='GET',token,body}={})=>{
  const response=await fetcher(base+path,{method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{
   ...(token?{Authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(!response.ok)throw Object.assign(Error('Matrix request refused'),{status:response.status});
  return response.json();
 };
}
export function makeMatrixTokenClient({homeserver,testOnlyLoopback=false,fetcher=globalThis.fetch}={}){
 const call=transport(homeserver,testOnlyLoopback,fetcher);
 return Object.freeze({
  async login(loginToken,deviceId){
   return call('/_matrix/client/v3/login',{method:'POST',body:{type:'m.login.token',token:loginToken,device_id:deviceId,initial_device_display_name:'PrintPilot Messenger',refresh_token:false}});
  },
  async whoami(token){return call('/_matrix/client/v3/account/whoami',{token})},
  async logout(token){await call('/_matrix/client/v3/logout',{method:'POST',token,body:{}})}
 });
}
export function makeSynapseRevocationClient({homeserver,serverName,adminToken,testOnlyLoopback=false,fetcher=globalThis.fetch}={}){
 if(typeof adminToken!=='string'||!adminToken)throw Error('Matrix administrator credential required');
 const call=transport(homeserver,testOnlyLoopback,fetcher);
 const path=id=>{if(!validMatrixId(id,serverName))throw Error('Unmanaged Matrix account');return '/_synapse/admin/v2/users/'+encodeURIComponent(id)};
 const request=(p,options={})=>call(p,{...options,token:adminToken});
 async function managed(id){
  const u=await request(path(id));if(u?.name!==id||u.admin!==false||u.is_guest===true||u.deactivated===true)throw Error('Account not safe to manage');return u;
 }
 return Object.freeze({
  async lockAndRevoke(id){
   const account=await managed(id);
   if(account.locked!==true)await request(path(id),{method:'PUT',body:{locked:true}});
   if((await managed(id)).locked!==true)throw Error('Matrix account lock not confirmed');
   const inventory=await request(path(id)+'/devices');
   if(!Array.isArray(inventory.devices)||inventory.devices.some(d=>typeof d.device_id!=='string'||!d.device_id))throw Error('Device inventory unavailable');
   const ids=inventory.devices.map(d=>d.device_id);
   if(ids.length)await request(path(id)+'/delete_devices',{method:'POST',body:{devices:ids}});
   const after=await request(path(id)+'/devices');
   if(!Array.isArray(after.devices)||after.devices.length!==0||(await managed(id)).locked!==true)throw Error('Matrix revocation not confirmed');
   return {locked:true,devicesRevoked:ids.length};
  }
 });
}
