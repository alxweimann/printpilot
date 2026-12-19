import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../src/index.js';
import publicDemo from '../src/preview-public.js';
import {messengerHtml} from '../src/messenger-ui.js';
import {productionPreview21Html} from '../src/production-preview-21.js';
import {testKeyring,seal,unseal} from '../src/messenger-crypto.js';
const P='/api/v2/messenger';
const testKeys=(active='one',keys={one:'a1'.repeat(32)})=>JSON.stringify({active,keys});
function openDb(){
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
 for(const name of ['0001_initial','0002_preview21','0003_job_comments','0004_materials','0005_material_details','0006_purchasing','0007_purchase_groups','0008_messenger_pilot'])sql.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
 for(const [id,role,initials,active] of [['admin','admin','AW',1],['user','user','MW',1],['third','user','LS',1],['display','display','TV',1],['inactive','user','ZZ',0],['empty','user','',1]])sql.prepare('INSERT INTO users(email,role,initials,active) VALUES(?,?,?,?)').run(id+'@example.test',role,initials,active);
 const db={prepare(source){let params=[];const stmt=sql.prepare(source);return {bind(...args){params=args;return this},async first(){return stmt.get(...params)||null},async all(){return {results:stmt.all(...params)}},async run(){return {meta:{changes:Number(stmt.run(...params).changes)}}}}}};
 const env={DB:db,MESSENGER_TEST_MODE:'isolated-test-only',MESSENGER_TEST_KEYS:testKeys()};
 return {sql,env,async call(path=P,method='GET',data,who='user',protect=true){
  const res=await worker.fetch(new Request('https://isolated.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json',...(protect?{'X-Requested-With':'PrintPilotMini'}:{})},body:data===undefined?undefined:JSON.stringify(data)}),env,who?{access:{getIdentity:async()=>({email:who+'@example.test'})}}:{});
  return {status:res.status,...await res.json()};
 }};
}
const messages=id=>P+'/rooms/'+id+'/messages',read=id=>P+'/rooms/'+id+'/read';
const send=(s,id,text,who='user',client_id=crypto.randomUUID())=>s.call(messages(id),'POST',{text,client_id},who);
async function room(s,kind,members,title='Mustergruppe',who='user'){
 const res=await s.call(P+'/rooms','POST',{kind,members,title},who);assert.ok([200,201].includes(res.status),JSON.stringify(res));return res.id;
}
test('messenger denies unauthenticated, display, inactive and incomplete accounts; isolated key gate fails closed',async()=>{
 const s=openDb();try{
  for(const who of [null,'display','inactive','empty'])assert.equal((await s.call(P,'GET',undefined,who)).status,403);
  const a=await s.call(P);assert.equal(a.status,200,JSON.stringify(a));assert.deepEqual(a.people,['AW','LS']);assert.equal(a.me,'MW');assert.equal(a.rooms[0].id,'team');assert.equal(a.security,'test-server-encryption-not-e2ee');
  assert.equal((await s.call(messages('team'),'POST',{text:'x',client_id:crypto.randomUUID()},'user',false)).status,415);
  delete s.env.MESSENGER_TEST_KEYS;
  assert.equal((await send(s,'team','Keine Speicherung')).status,503);
  assert.equal((await s.call(P)).status,503);
  assert.equal(s.sql.prepare('SELECT count(*) n FROM messenger_messages').get().n,0);
  s.env.MESSENGER_TEST_KEYS=testKeys();delete s.env.MESSENGER_TEST_MODE;
  assert.equal((await send(s,'team','Keine Speicherung')).status,503);
 }finally{s.sql.close()}
});
test('team messages store only ciphertext with server identity, validate content, retry safely and track unread',async()=>{
 const s=openDb();try{
  const id=crypto.randomUUID(),text='Muster: 100 Stück auf A4 falzen. 🧪';
  assert.equal((await send(s,'team','  ')).status,422);
  assert.equal((await send(s,'team','a'.repeat(4001))).status,422);
  assert.equal((await send(s,'team','Hallo\u0000')).status,422);
  const r=await s.call(messages('team'),'POST',{text,client_id:id,sender:'AW',own:false});
  assert.equal(r.status,201,JSON.stringify(r));assert.equal(r.message.sender,'MW');assert.equal(r.message.own,true);assert.equal(r.message.text,text);
  const row=s.sql.prepare('SELECT * FROM messenger_messages').get();assert.equal(row.sender_email,'user@example.test');assert.equal(row.key_id,'one');assert.equal(row.nonce.length,16);assert.ok(!JSON.stringify(row).includes(text));
  assert.equal((await send(s,'team',text,'user',id)).status,200);
  assert.equal((await send(s,'team','anderer Inhalt','user',id)).status,409);
  assert.equal(s.sql.prepare('SELECT count(*) n FROM messenger_messages').get().n,1);
  let a=await s.call(P,'GET',undefined,'admin');assert.equal(a.rooms[0].unread,1);
  const m=await s.call(messages('team'),'GET',undefined,'admin');assert.equal(m.messages[0].text,text);assert.equal(m.messages[0].own,false);assert.equal(m.messages[0].sender,'MW');
  assert.equal((await s.call(read('team'),'POST',{seq:r.message.seq+10},'admin')).status,409);
  assert.equal((await s.call(read('team'),'POST',{seq:r.message.seq},'admin')).status,200);
  a=await s.call(P,'GET',undefined,'admin');assert.equal(a.rooms[0].unread,0);
  assert.equal(s.sql.prepare('SELECT COUNT(*) n FROM audit_log').get().n,0);
 }finally{s.sql.close()}
});
test('direct chats are unique and private; administrators cannot read conversations they do not belong to',async()=>{
 const s=openDb();try{
  const id=await room(s,'direct',['LS']);
  assert.equal(await room(s,'direct',['MW'],'','third'),id);
  assert.equal((await send(s,id,'Nur LS und MW lesen')).status,201);
  assert.equal((await s.call(messages(id),'GET',undefined,'third')).messages[0].text,'Nur LS und MW lesen');
  assert.equal((await s.call(messages(id),'GET',undefined,'admin')).status,404);
  assert.equal((await send(s,id,'Unerlaubt','admin')).status,404);
  assert.equal((await s.call(read(id),'POST',{seq:1},'admin')).status,404);
  assert.ok(!(await s.call(P,'GET',undefined,'admin')).rooms.some(r=>r.id===id));
  const view=await s.call(P);assert.equal(view.rooms.find(r=>r.id===id).title,'LS');assert.ok(!JSON.stringify(view).includes('@example.test'));
  assert.equal((await s.call(P+'/rooms','POST',{kind:'direct',members:['TV']})).status,409);
  assert.equal((await s.call(P+'/rooms','POST',{kind:'direct',members:['ZZ']})).status,409);
  assert.equal((await s.call(P+'/rooms','POST',{kind:'direct',members:['MW']})).status,422);
 }finally{s.sql.close()}
});
test('private groups have fixed membership, encrypted names, distinct messages and revocation when disabled',async()=>{
 const s=openDb();try{
  const id=await room(s,'group',['LS'],'Muster Weiterverarbeitung');
  const box=s.sql.prepare('SELECT * FROM messenger_rooms WHERE id=?').get(id);assert.ok(!JSON.stringify(box).includes('Muster Weiterverarbeitung'));assert.ok(box.title_box);
  assert.equal((await s.call(P)).rooms.find(r=>r.id===id).title,'Muster Weiterverarbeitung');
  assert.equal((await send(s,id,'Gruppenmeldung','third')).status,201);
  assert.equal((await s.call(messages(id))).messages[0].sender,'LS');
  assert.equal((await s.call(messages(id),'GET',undefined,'admin')).status,404);
  assert.equal((await s.call(P+'/rooms','POST',{kind:'group',title:'x',members:['LS','LS']})).status,422);
  assert.equal((await s.call(P+'/rooms','POST',{kind:'group',title:'',members:['LS']})).status,422);
  assert.equal((await s.call(P+'/rooms','POST',{kind:'group',title:'x',members:['LS','TV']})).status,409);
  assert.equal(s.sql.prepare('SELECT count(*) n FROM messenger_rooms').get().n,2);
  assert.throws(()=>s.sql.prepare('DELETE FROM messenger_members WHERE room_id=?').run(id));
  s.sql.prepare("UPDATE users SET active=0 WHERE email='third@example.test'").run();
  assert.equal((await s.call(messages(id),'GET',undefined,'third')).status,403);
  assert.equal((await send(s,id,'Nicht erlaubt','third')).status,403);
 }finally{s.sql.close()}
});
test('key rotation retains historical ciphertext and rejects decryption if old key unavailable; AAD binds room and sender',async()=>{
 const s=openDb();try{
  const a=await send(s,'team','Alt');assert.equal(a.status,201);
  s.env.MESSENGER_TEST_KEYS=testKeys('two',{one:'a1'.repeat(32),two:'b2'.repeat(32)});
  const b=await send(s,'team','Neu');assert.equal(b.status,201);const page=await s.call(messages('team'));assert.deepEqual(page.messages.map(m=>m.text),['Alt','Neu']);
  assert.deepEqual(s.sql.prepare('SELECT key_id FROM messenger_messages ORDER BY seq').all().map(r=>r.key_id),['one','two']);
  s.env.MESSENGER_TEST_KEYS=testKeys('two',{two:'b2'.repeat(32)});
  const denied=await s.call(messages('team'));assert.equal(denied.status,503);assert.ok(!JSON.stringify(denied).includes('Alt'));
  const ring=await testKeyring(s.env);const x=await seal(ring,'Muster',['message','one','id','actor']);assert.equal(await unseal(ring,x,['message','one','id','actor']),'Muster');
  await assert.rejects(unseal(ring,x,['message','other','id','actor']));
  await assert.rejects(unseal(ring,{...x,box:x.box.slice(0,-4)+'AAAA'},['message','one','id','actor']));
  assert.equal(await testKeyring({MESSENGER_TEST_MODE:'isolated-test-only',MESSENGER_TEST_KEYS:'{}'}),null);
  assert.equal(await testKeyring({MESSENGER_TEST_MODE:'isolated-test-only',MESSENGER_TEST_KEYS:testKeys('one',{one:'a1'.repeat(32),two:'a1'.repeat(32)})}),null);
 }finally{s.sql.close()}
});
test('message history is cursor paginated without gaps; read markers cannot cross rooms or move backwards',async()=>{
 const s=openDb();try{
  for(let i=1;i<=53;i++)assert.equal((await send(s,'team','Muster '+i)).status,201);
  const latest=await s.call(messages('team'));assert.equal(latest.messages.length,50);assert.equal(latest.hasMore,true);assert.equal(latest.messages[0].text,'Muster 4');
  const early=await s.call(messages('team')+'?before='+latest.messages[0].seq);assert.equal(early.messages.length,3);assert.equal(early.hasMore,false);
  const newer=await s.call(messages('team')+'?after='+early.messages[2].seq);assert.equal(newer.messages.length,50);assert.equal(newer.messages.at(-1).text,'Muster 53');
  assert.equal((await s.call(messages('team')+'?before=0')).status,422);
  assert.equal((await s.call(messages('team')+'?before=1&after=0')).status,422);
  const id=await room(s,'direct',['AW']);const m=await send(s,id,'Privat');
  assert.equal((await s.call(read('team'),'POST',{seq:m.message.seq},'admin')).status,409);
  const high=latest.messages.at(-1).seq;assert.equal((await s.call(read('team'),'POST',{seq:high},'admin')).last_seq,high);
  assert.equal((await s.call(read('team'),'POST',{seq:early.messages[0].seq},'admin')).last_seq,high);
 }finally{s.sql.close()}
});
test('public messenger demo has working offline markup and cannot access any message API',async()=>{
 const h=await publicDemo.fetch(new Request('https://demo.invalid/messenger'));
 assert.equal(h.status,200);assert.match(h.headers.get('content-security-policy'),/connect-src 'none'/);
 const body=await h.text();for(const marker of ['ÖFFENTLICHE DESIGNVORSCHAU','const DEMO=true','Neuer Chat','Direktnachricht','Weiterverarbeitung','Nachricht schreiben'])assert.ok(body.includes(marker),marker);
 assert.doesNotThrow(()=>new Function(body.split('<script>')[1].split('</script>')[0]));assert.doesNotMatch(body,/merge\(\[result\.message\]\)/);
 assert.match(messengerHtml(false),/KEINE Ende-zu-Ende-Verschlüsselung/);assert.match(productionPreview21Html,/href="\/messenger"/);
 assert.equal((await publicDemo.fetch(new Request('https://demo.invalid'+P))).status,404);
 assert.equal((await publicDemo.fetch(new Request('https://demo.invalid/messenger',{method:'POST'}))).status,405);
 const s=openDb();try{
  for(const who of ['admin','user','display']){
   const res=await worker.fetch(new Request('https://isolated.test/messenger'),s.env,{access:{getIdentity:async()=>({email:who+'@example.test'})}});
   assert.equal(res.status,who==='display'?403:200);
  }
 }finally{s.sql.close()}
});
