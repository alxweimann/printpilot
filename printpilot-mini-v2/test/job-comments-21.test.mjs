import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import publicDemo from '../src/preview-public.js';
import {productionPreview21Html as html} from '../src/production-preview-21.js';

function ctx(email='staff@example.com'){return {access:{getIdentity:async()=>({email})}}}
function dbForRole(role='user'){
 let statements=[];
 const db={
  prepare(sql){
   let bound=[];
   return {sql,bind(...x){bound=x;return this},get bound(){return bound},
     async first(){
       if(sql.startsWith('SELECT role'))return {role};
       if(sql.startsWith('SELECT initials'))return {initials:'MW'};
       if(sql.startsWith('SELECT id,archived FROM jobs'))return {id:'27145',archived:0};
       return null;
     },
     async all(){
       if(sql.includes('FROM job_comments'))return {results:[{id:'one',job_id:'27145',actor_initials:'MW',message:'Testnachricht',created_at:'2026-12-19 10:00:00'}]};
       return {results:[]};
     }
   };
  },
  async batch(items){statements=items;return [{meta:{changes:1}},{meta:{changes:1}}]},
  get statements(){return statements}
 };
 return db
}
function request(path,method='GET',data){
 return new Request('https://staging.invalid'+path,{method,headers:method==='GET'?{}:{'Content-Type':'application/json','X-Requested-With':'PrintPilotMini'},body:data===undefined?undefined:JSON.stringify(data)})
}
test('comments require Cloudflare Access and a D1 user',async()=>{
 const db=dbForRole();
 assert.equal((await worker.fetch(request('/api/v2/jobs/27145/comments'),{DB:db},{})).status,403);
 assert.equal((await worker.fetch(request('/api/v2/jobs/27145/comments'),{DB:db},ctx())).status,200);
});
test('display role reads but cannot post comments',async()=>{
 const db=dbForRole('display');
 assert.equal((await worker.fetch(request('/api/v2/jobs/27145/comments'),{DB:db},ctx())).status,200);
 assert.equal((await worker.fetch(request('/api/v2/jobs/27145/comments','POST',{message:'Hallo'}),{DB:db},ctx())).status,403);
});
test('USER posts append-only comments and stores server-generated author, audit record',async()=>{
 const db=dbForRole('user');
 const response=await worker.fetch(request('/api/v2/jobs/27145/comments','POST',{message:'  Falzen fertig  ',actor:'fake@example.com',actor_initials:'XXX'}),{DB:db},ctx());
 assert.equal(response.status,201,await response.text());
 const body=await response.json();
 assert.equal(body.comment.actor_initials,'MW');
 assert.equal(body.comment.message,'Falzen fertig');
 assert.equal(db.statements.length,2);
 assert.match(db.statements[0].sql,/INSERT INTO job_comments/);
 assert.equal(db.statements[0].bound[2],'staff@example.com');
 assert.equal(db.statements[0].bound[3],'MW');
 assert.equal(db.statements[0].bound[4],'Falzen fertig');
 assert.match(db.statements[1].sql,/audit_log/);
});
test('reject blank, oversized and control-character comments',async()=>{
 const db=dbForRole();
 for(const message of ['    ','x'.repeat(1501),'Null\u0000Byte']){
  const res=await worker.fetch(request('/api/v2/jobs/27145/comments','POST',{message}),{DB:db},ctx());
  assert.equal(res.status,422,message.slice(0,12));
 }
 assert.equal(db.statements.length,0);
});
test('2.1 preview has a dedicated comment panel; public demo has no comment endpoints',async()=>{
 assert.match(html,/Auftragskommentare/);
 assert.match(html,/comments-panel/);
 assert.match(html,/postComment/);
 assert.doesNotThrow(()=>new Function(html.split('<script>')[1].split('</script>')[0]));
 const response=await publicDemo.fetch(request('/'));
 assert.equal(response.status,200);
 const page=await response.text();
 assert.match(page,/demo-c1/);
 assert.match(page,/ÖFFENTLICHE DESIGNVORSCHAU/);
 assert.equal((await publicDemo.fetch(request('/api/v2/jobs/27145/comments'))).status,404);
});
