// Server-only login broker. The email and binding cookie MUST be taken from
// the authenticated PrintPilot server context, never a request body/header
// containing a user-supplied identity. No credentials stored in D1.
import {readMatrixAccount,readMatrixAuthorization,validMatrixConfig,eligibleSql,marker,binding} from './authorization-db.mjs';
const denied=()=>({allowed:false});
const tokenOK=t=>typeof t==='string'&&t.length>0&&t.length<=8192&&!/[\x00-\x20\x7f]/.test(t);
const uuid=()=>crypto.randomUUID();
const row=async(db,sql,...params)=>(await db.prepare(sql).bind(...params).all()).results?.[0];
const change=async(db,sql,...params)=>(await db.prepare(sql).bind(...params).run()).meta?.changes===1;
export function makeMatrixLoginBroker(db,matrix,{homeserver,serverName,appOrigin}={}){
 const config={homeserver,serverName};
 if(!validMatrixConfig(config)||new URL(appOrigin).origin!==appOrigin||!appOrigin.startsWith('https://')||typeof matrix?.login!=='function')throw Error('Invalid broker configuration');
 async function begin({email,bindingId}={}){
  try{
   const account=await readMatrixAccount(db,email,config);if(!account)return denied();
   if(bindingId&&!binding.test(bindingId))return denied();
   const existing=bindingId?await row(db,"SELECT * FROM test_matrix_device_bindings WHERE binding_id=? AND email=? AND enabled=1",bindingId,account.email):null;
   if(bindingId&&!existing)return denied(); // never silently replace a lost binding
   const id=existing?.binding_id??uuid(),device=existing?.matrix_device_id??('PP-'+uuid()),state=uuid();
   // Expired unclaimed attempts can be replaced; an in-flight exchange holds
   // the reservation even if the user attempts another login in a second tab.
   await db.prepare("DELETE FROM test_matrix_login_attempts WHERE expires_at<=unixepoch()").bind().run();
   const inserted=await change(db,`INSERT OR IGNORE INTO test_matrix_login_attempts(state_id,binding_id,email,matrix_user_id,matrix_device_id,new_binding,expires_at)
    SELECT ?,?,?,?,?,?,unixepoch()+300 WHERE
      (SELECT count(*) FROM test_matrix_login_attempts WHERE email=?)<8
      AND ((SELECT count(*) FROM test_matrix_device_bindings WHERE email=? AND enabled=1)<20 OR ?=0)`,
    state,id,account.email,account.userId,device,existing?0:1,account.email,account.email,existing?0:1);
   if(!inserted)return denied();
   const redirect=new URL('/matrix-login',appOrigin);redirect.searchParams.set('state',state);
   const sso=new URL('/_matrix/client/v3/login/sso/redirect',homeserver);sso.searchParams.set('redirectUrl',redirect.href);
   return {allowed:true,state,ssoUrl:sso.href};
  }catch{return denied()}
 }
 async function exchange({email,bindingId}={}, {state,loginToken}={}){
  let issued=null,attempt,committed=false,claimed=false;
  try{
   if(!binding.test(state||'')||!tokenOK(loginToken))return denied();
   const account=await readMatrixAccount(db,email,config);if(!account)return denied();
   attempt=await row(db,"SELECT * FROM test_matrix_login_attempts WHERE state_id=? AND email=? AND expires_at>unixepoch()",state,account.email);
   if(!attempt||attempt.matrix_user_id!==account.userId||
      (attempt.new_binding===1?!!bindingId:bindingId!==attempt.binding_id))return denied();
   if(!await change(db,"UPDATE test_matrix_login_attempts SET claimed=1 WHERE state_id=? AND email=? AND claimed=0 AND expires_at>unixepoch()",state,account.email))return denied();
   claimed=true;
   // For existing devices, never resurrect a disabled device binding.
   if(!attempt.new_binding&&!await row(db,"SELECT 1 FROM test_matrix_device_bindings WHERE binding_id=? AND email=? AND enabled=1 AND matrix_device_id=?",attempt.binding_id,account.email,attempt.matrix_device_id))throw Error('Device revoked');
   const result=await matrix.login(loginToken,attempt.matrix_device_id);loginToken=undefined;
   if(tokenOK(result?.access_token))issued=result.access_token;
   if(!issued||result.user_id!==account.userId||result.device_id!==attempt.matrix_device_id)throw Error('Wrong Matrix account');
   const who=await matrix.whoami(issued);
   if(who?.user_id!==account.userId||who.device_id!==attempt.matrix_device_id||who.is_guest===true)throw Error('Wrong Matrix session');
   // The same SQL gate is re-evaluated in the write statement to close the
   // rights-change window during the remote token exchange.
   const where=`EXISTS(SELECT 1 FROM eligible WHERE email=? AND matrix_user_id=?) AND
     EXISTS(SELECT 1 FROM test_matrix_login_attempts WHERE state_id=? AND claimed=1 AND expires_at>unixepoch())`;
   if(attempt.new_binding){
    committed=await change(db,`${eligibleSql} INSERT OR IGNORE INTO test_matrix_device_bindings(binding_id,email,matrix_device_id,enabled,expires_at,store_ready)
      SELECT ?,?,?,1,unixepoch()+28800,0 WHERE ${where}`,
     marker,attempt.binding_id,account.email,attempt.matrix_device_id,account.email,account.userId,state);
   }else{
    committed=await change(db,`${eligibleSql} UPDATE test_matrix_device_bindings SET expires_at=unixepoch()+28800
      WHERE binding_id=? AND email=? AND matrix_device_id=? AND enabled=1 AND ${where}`,
     marker,attempt.binding_id,account.email,attempt.matrix_device_id,account.email,account.userId,state);
   }
   if(!committed)throw Error('Device not authorized');
   const verdict=await readMatrixAuthorization(db,{email:account.email,bindingId:attempt.binding_id},config);
   const saved=await row(db,"SELECT store_ready FROM test_matrix_device_bindings WHERE binding_id=? AND enabled=1",attempt.binding_id);
   if(!verdict.allowed||!saved)throw Error('Authorization changed');
   const grant={...verdict,allowNewStore:saved.store_ready===0,accessToken:issued};
   issued=null;return {allowed:true,bindingId:attempt.binding_id,grant};
  }catch{
   if(issued){try{await matrix.logout(issued)}catch{}}
   if(committed&&attempt?.new_binding){try{await change(db,"UPDATE test_matrix_device_bindings SET enabled=0 WHERE binding_id=?",attempt.binding_id)}catch{}}
   return denied();
  }finally{loginToken=undefined;if(claimed){try{await change(db,"DELETE FROM test_matrix_login_attempts WHERE state_id=? AND claimed=1",state)}catch{}}}
 }
 async function authorize(context){return readMatrixAuthorization(db,context,config)}
 async function confirmStore(context){
  try{
   const verdict=await authorize(context);if(!verdict.allowed)return denied();
   const ok=await change(db,`${eligibleSql} UPDATE test_matrix_device_bindings SET store_ready=1
    WHERE binding_id=? AND email=? AND enabled=1 AND expires_at>unixepoch() AND
    EXISTS(SELECT 1 FROM eligible WHERE email=? AND matrix_user_id=?)`,
    marker,context.bindingId,context.email.trim().toLowerCase(),context.email.trim().toLowerCase(),verdict.userId);
   return ok?{allowed:true}:denied();
  }catch{return denied()}
 }
 return Object.freeze({begin,exchange,authorize,confirmStore});
}
