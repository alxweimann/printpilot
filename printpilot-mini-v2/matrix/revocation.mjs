// Isolated reconciliation job; NOT a browser endpoint or deployed cron.
// Keep denied accounts locked until explicitly reviewed and re-provisioned.
import {eligibleSql,marker,validMatrixConfig,validMatrixId} from './authorization-db.mjs';
export async function reconcileMatrixRevocations(db,admin,config){
 if(!validMatrixConfig(config))throw Error('Invalid Matrix configuration');
 const results=[];
 const rows=await db.prepare(`${eligibleSql}
 SELECT m.email,m.matrix_user_id,m.sso_provider,m.sso_subject FROM test_matrix_identities m
 WHERE EXISTS(SELECT 1 FROM printpilot_test_environment WHERE id=1 AND marker=?)
 AND (m.revocation_state='pending' OR (m.revocation_state='active' AND NOT EXISTS(SELECT 1 FROM eligible WHERE email=m.email)))
 ORDER BY m.email`).bind(marker,marker).all();
 for(const {email,matrix_user_id:id,sso_provider:provider,sso_subject:subject} of rows.results){
  if(!validMatrixId(id,config.serverName)){results.push({email,status:'pending'});continue}
  try{
   const claimed=await db.prepare(`${eligibleSql} UPDATE test_matrix_identities SET revocation_state='pending'
    WHERE email=? AND matrix_user_id=? AND EXISTS(SELECT 1 FROM printpilot_test_environment WHERE id=1 AND marker=?)
    AND (revocation_state='pending' OR (revocation_state='active' AND NOT EXISTS(SELECT 1 FROM eligible WHERE email=?)))`)
    .bind(marker,email,id,marker,email).run();
   if(claimed.meta?.changes!==1)continue;
   await db.prepare('UPDATE test_matrix_device_bindings SET enabled=0 WHERE email=?').bind(email).run();
   await db.prepare('DELETE FROM test_matrix_login_attempts WHERE email=?').bind(email).run();
   const proof=await admin.lockAndRevoke(id,provider?{provider,subject}:undefined);
   if(proof?.locked!==true)throw Error('Missing revocation confirmation');
   const done=await db.prepare("UPDATE test_matrix_identities SET revocation_state='revoked' WHERE email=? AND matrix_user_id=? AND revocation_state='pending'").bind(email,id).run();
   if(done.meta?.changes!==1)throw Error('Revocation not persisted');
   results.push({email,status:'revoked'});
  }catch{results.push({email,status:'pending'})}
 }
 return results;
}
