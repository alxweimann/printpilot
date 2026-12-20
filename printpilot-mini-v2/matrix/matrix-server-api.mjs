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
 function assertExternal(account,{provider,subject}){
  if(!Array.isArray(account.external_ids)||account.external_ids.length!==1||account.external_ids[0].auth_provider!==provider||account.external_ids[0].external_id!==subject)throw Error('SSO identity mismatch');
 }
 return Object.freeze({
  async provision(id,{provider,subject,initials}){
   if(!/^oidc-[a-zA-Z0-9_-]+$/.test(provider)||typeof subject!=='string'||!subject||subject.length>255)throw Error('Invalid SSO mapping');
   let account;
   try{account=await managed(id)}catch(e){
    if(e.status!==404)throw e;
    // A password is deliberately absent; the only sign-in is the configured IdP.
    await request(path(id),{method:'PUT',body:{admin:false,displayname:initials,external_ids:[{auth_provider:provider,external_id:subject}]}});
    account=await managed(id);
   }
   assertExternal(account,{provider,subject});
   if(account.locked===true)await request(path(id),{method:'PUT',body:{locked:false}});
   const after=await managed(id);assertExternal(after,{provider,subject});
   if(after.locked!==false)throw Error('Matrix account activation not confirmed');
   return {active:true};
  },
  async listDevices(id,external){
   const account=await managed(id);if(external)assertExternal(account,external);
   const inventory=await request(path(id)+'/devices');
   if(!Array.isArray(inventory.devices))throw Error('Device inventory unavailable');
   return inventory.devices.map(d=>({deviceId:d.device_id,displayName:d.display_name??'',lastSeen:d.last_seen_ts??null}));
  },
  async revokeDevice(id,deviceId,external){
   const account=await managed(id);if(external)assertExternal(account,external);
   if(typeof deviceId!=='string'||!deviceId||deviceId.length>255)throw Error('Invalid device');
   await request(path(id)+'/delete_devices',{method:'POST',body:{devices:[deviceId]}});
   const after=await request(path(id)+'/devices');
   if(!Array.isArray(after.devices)||after.devices.some(d=>d.device_id===deviceId))throw Error('Device revocation not confirmed');
   return {revoked:true};
  },
  async lockAndRevoke(id,external){
   let account;try{account=await managed(id)}catch(e){if(external&&e.status===404)return {locked:true,devicesRevoked:0};throw e}
   if(external)assertExternal(account,external);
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
