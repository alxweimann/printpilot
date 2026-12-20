// Server-side authorization snapshot for the future Matrix login broker.
// Input MUST come from a verified server session (not URL/body/header values
// provided by the browser). Read-only and not yet mounted on any Worker.
// No tokens, passwords, recovery keys or messages in this database.
const INVALID=()=>({allowed:false});
export const marker='printpilot-mini-v21-test-only-20261219';
const mxid=/^@[a-z0-9._=+\/-]+:[a-z0-9.-]+(?::\d+)?$/i;
const server=/^[a-z0-9.-]+(?::\d+)?$/i;
export const binding=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const eligibleSql=`WITH eligible AS (
   SELECT u.email,u.initials,m.matrix_user_id
   FROM users u JOIN test_matrix_identities m ON m.email=u.email
   JOIN test_module_config c ON c.id=1 AND c.messenger=1
   JOIN printpilot_test_environment e ON e.id=1 AND e.marker=?
   LEFT JOIN test_user_module_grants g ON g.email=u.email
   WHERE u.active=1 AND u.role IN ('admin','user') AND m.enabled=1 AND m.revocation_state='active'
    AND length(u.initials) BETWEEN 2 AND 4
    AND ((u.role='admin' AND EXISTS(SELECT 1 FROM test_superadmins s WHERE s.email=u.email)) OR g.messenger=1)
  )`;
export const validMatrixId=(id,serverName)=>typeof id==='string'&&mxid.test(id)&&id.slice(id.indexOf(':')+1)===serverName;
export const validMatrixConfig=({homeserver,serverName}={})=>{
 try{const base=new URL(homeserver);return base.protocol==='https:'&&base.origin===homeserver&&server.test(serverName||'')}catch{return false}
};
export async function readMatrixAccount(db,email,config){
 if(!validMatrixConfig(config)||typeof email!=='string'||!email.trim()||email.length>254)return null;
 const result=await db.prepare(`${eligibleSql} SELECT email,matrix_user_id FROM eligible WHERE email=?`).bind(marker,email.trim().toLowerCase()).all();
 const row=result.results?.[0];
 return result.results?.length===1&&validMatrixId(row.matrix_user_id,config.serverName)?{email:row.email,userId:row.matrix_user_id}:null;
}
export async function readMatrixAuthorization(db,{email,bindingId}={}, {homeserver,serverName}={}){
 try{
  // Exactly one server-pinned origin; the authenticated caller does not choose it.
  const base=new URL(homeserver);
  if(base.protocol!=='https:'||base.origin!==homeserver||!server.test(serverName||'')||typeof email!=='string'||!email.trim()||email.length>254||!binding.test(bindingId||''))return INVALID();
  // One statement observes the existing global module switch, user grant,
  // account role, active flag, provisioning map and device binding together.
  // SUPERADMIN inherits global switch only; a normal admin needs own grant.
  const result=await db.prepare(`${eligibleSql}
  SELECT me.matrix_user_id AS user_id,b.matrix_device_id AS device_id,
         peer.matrix_user_id AS peer_id,peer.initials AS peer_label
  FROM eligible me JOIN test_matrix_device_bindings b ON b.email=me.email
  CROSS JOIN eligible peer
  WHERE me.email=? AND b.binding_id=? AND b.enabled=1 AND b.expires_at>unixepoch()
  ORDER BY peer.matrix_user_id LIMIT 201`).bind(marker,email.trim().toLowerCase(),bindingId).all();
  const rows=result.results;
  if(!Array.isArray(rows)||!rows.length||rows.length>200)return INVALID();
  const {user_id:userId,device_id:deviceId}=rows[0],validId=id=>typeof id==='string'&&mxid.test(id)&&id.slice(id.indexOf(':')+1)===serverName;
  if(!validId(userId)||typeof deviceId!=='string'||!deviceId||deviceId.length>255||/[\x00-\x1f\x7f]/.test(deviceId)||
     rows.some(r=>r.user_id!==userId||r.device_id!==deviceId||!validId(r.peer_id)||typeof r.peer_label!=='string'||!r.peer_label.trim())||
     new Set(rows.map(r=>r.peer_id)).size!==rows.length)return INVALID();
  return {allowed:true,homeserver,userId,deviceId,people:rows.filter(r=>r.peer_id!==userId).map(r=>({id:r.peer_id,label:r.peer_label}))};
 }catch{return INVALID()}
}
