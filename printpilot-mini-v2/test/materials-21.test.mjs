import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../src/index.js';
import demo from '../src/preview-public.js';
import {materialModelScript,CATEGORIES,UNITS,WHOLE_UNITS,MAX_MILLI,cleanText,toMilli,validateArticle,validateMovement} from '../src/material-model.js';
import {materialHtml} from '../src/material-ui.js';
import {productionPreview21Html} from '../src/production-preview-21.js';

const base='/api/v2/materials';
const article={sku:'PAP-01',name:'Musterpapier 135 g',category:'Papier',location:'A-01',unit:'Bogen',minimum:'100'};
const context=(role='admin')=>({access:{getIdentity:async()=>({email:role+'@example.test'})}});
function makeDb(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('PRAGMA foreign_keys=ON');
 for(const name of ['0001_initial','0002_preview21','0003_job_comments','0004_materials'])sql.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
 for(const [role,initials] of [['admin','AW'],['user','MW'],['display','TV']])sql.prepare('INSERT INTO users(email,role,initials) VALUES(?,?,?)').run(role+'@example.test',role,initials);
 const db={
  prepare(source){
   let params=[];const stmt=sql.prepare(source);
   return {bind(...args){params=args;return this},
    async first(){return stmt.get(...params)||null},
    async all(){return {results:stmt.all(...params)}},
    async run(){return {meta:{changes:Number(stmt.run(...params).changes)}}}
   };
  },
  async batch(statements){sql.exec('BEGIN');try{const result=[];for(const stmt of statements)result.push(await stmt.run());sql.exec('COMMIT');return result}catch(e){sql.exec('ROLLBACK');throw e}}
 };
 return {sql,db};
}
function req(path,method='GET',data,protect=true){
 return new Request('https://isolated.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json',...(protect?{'X-Requested-With':'PrintPilotMini'}:{})},body:data===undefined?undefined:JSON.stringify(data)});
}
function setup(){
 const {sql,db}=makeDb();
 return {sql,db,async call(path=base,method='GET',data,role='admin',protect=true){const r=await worker.fetch(req(path,method,data,protect),{DB:db},role?context(role):{});return {status:r.status,...await r.json()}},async create(data=article){const r=await this.call(base,'POST',data);assert.equal(r.status,201,JSON.stringify(r));return r.material}};
}

test('migration runs on separate SQLite database and preserves existing schema',()=>{
 const {sql}=makeDb();
 const tables=sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x=>x.name);
 for(const t of ['jobs','users','job_comments','finishing_steps','materials','material_movements','audit_log'])assert.ok(tables.includes(t),t);
 sql.close();
});
test('material routes require authenticated active user; roles and write header enforced',async()=>{
 const s=setup();
 assert.equal((await s.call(base,'GET',undefined,null)).status,403);
 assert.equal((await worker.fetch(req('/materials'),{DB:s.db},{})).status,403);
 assert.equal((await worker.fetch(req('/materials'),{DB:s.db},context('display'))).status,200);
 for(const role of ['user','display']){
  assert.equal((await s.call(base,'GET',undefined,role)).status,200);
  assert.equal((await s.call(base,'POST',article,role)).status,403);
 }
 assert.equal((await s.call(base,'POST',article,'admin',false)).status,415);
 s.sql.close();
});
test('admin creates article at zero, case-insensitive SKU duplicate, rejects invalid fields',async()=>{
 const s=setup(),a=await s.create({...article,stock_milli:123456});
 assert.equal(a.stock_milli,0);assert.equal(a.minimum_milli,100000);assert.equal(a.revision,1);
 assert.equal((await s.call(base,'POST',{...article,sku:'pap-01'})).status,409);
 for(const data of [{...article,sku:''},{...article,category:'Fake'},{...article,unit:'Dosen'},{...article,minimum:'1.5'},{...article,minimum:'-1'},{...article,minimum:'1000000001'},{...article,location:'x\u0000y'}]){
  assert.equal((await s.call(base,'POST',data)).status,422);
 }
 assert.equal((await s.call()).materials.length,1);
 assert.equal(s.sql.prepare("SELECT COUNT(*) n FROM audit_log WHERE entity_type='material'").get().n,1);
 s.sql.close();
});
test('admin changes master data, protects revisions and catalog from USER',async()=>{
 const s=setup(),a=await s.create(),p=base+'/'+a.id;
 const payload={...article,name:'Neuer Name',minimum:'120',revision:1,stock_milli:999};
 assert.equal((await s.call(p,'PUT',payload,'user')).status,403);
 const r=await s.call(p,'PUT',payload);assert.equal(r.status,200);assert.equal(r.material.name,'Neuer Name');assert.equal(r.material.stock_milli,0);assert.equal(r.material.revision,2);
 assert.equal((await s.call(p,'PUT',payload)).status,409);
 assert.equal((await s.call(p,'DELETE',{})).status,405);
 s.sql.close();
});
test('USER can book stock, DISPLAY cannot; server identity and append-only history retained',async()=>{
 const s=setup(),a=await s.create(),p=base+'/'+a.id+'/movements';
 const input={direction:'in',quantity:'500',revision:1,note:'Lieferschein 123',actor:'fake',actor_initials:'BAD'};
 assert.equal((await s.call(p,'POST',input,'display')).status,403);
 const r=await s.call(p,'POST',input,'user');assert.equal(r.status,201,JSON.stringify(r));assert.equal(r.material.stock_milli,500000);assert.equal(r.material.revision,2);
 assert.equal((await s.call(p,'POST',input,'user')).status,409);
 const out=await s.call(p,'POST',{direction:'out',quantity:'450',revision:2,note:'Auftrag A'},'user');
 assert.equal(out.status,201);assert.equal(out.material.stock_milli,50000);
 const history=await s.call(p,'GET',undefined,'display');
 assert.equal(history.movements.length,2);assert.equal(history.movements[0].stock_after_milli,50000);assert.equal(history.movements[0].actor_initials,'MW');assert.equal(history.movements[0].actor,undefined);
 assert.ok(history.movements[0].created_at);assert.equal(history.movements[1].note,'Lieferschein 123');
 assert.equal(s.sql.prepare('SELECT actor FROM material_movements ORDER BY seq LIMIT 1').get().actor,'user@example.test');
 assert.throws(()=>s.sql.exec('DELETE FROM material_movements'));assert.throws(()=>s.sql.exec("UPDATE material_movements SET note='tampered'"));
 s.sql.close();
});
test('no negative stock, invalid quantities or unit changes after booking',async()=>{
 const s=setup(),a=await s.create(),p=base+'/'+a.id,m=p+'/movements';
 assert.equal((await s.call(m,'POST',{direction:'out',quantity:'1',revision:1},'user')).status,409);
 for(const quantity of ['0','-1','1.2','1e3','1.0001','1000000001']){
  assert.equal((await s.call(m,'POST',{direction:'in',quantity,revision:1},'user')).status,422,quantity);
 }
 assert.equal((await s.call(m,'GET')).movements.length,0);
 assert.equal((await s.call(m,'POST',{direction:'in',quantity:'2',revision:1},'user')).status,201);
 assert.equal((await s.call(p,'PUT',{...article,unit:'kg',revision:2})).status,409);
 assert.equal((await s.call(m,'POST',{direction:'out',quantity:'3',revision:2},'user')).status,409);
 assert.equal((await s.call(p)).material.stock_milli,2000);
 s.sql.close();
});
test('decimal units use exact integer arithmetic and history pages do not overlap',async()=>{
 const s=setup(),a=await s.create({...article,sku:'FOL-1',unit:'m',category:'Folien',minimum:'0.3'}),p=base+'/'+a.id+'/movements';
 for(let i=1;i<=53;i++){
  const r=await s.call(p,'POST',{direction:'in',quantity:'0.1',revision:i},'user');assert.equal(r.status,201);assert.equal(r.material.stock_milli,i*100);
 }
 const first=await s.call(p);assert.equal(first.movements.length,50);assert.ok(first.next);
 const second=await s.call(p+'?before='+first.next);assert.equal(second.movements.length,3);assert.equal(second.next,null);
 assert.equal(new Set([...first.movements,...second.movements].map(m=>m.seq)).size,53);
 s.sql.close();
});
test('stale or invalid ledger write cannot change balance',async()=>{
 const s=setup(),a=await s.create();
 assert.throws(()=>s.sql.prepare('INSERT INTO material_movements(id,material_id,direction,quantity_milli,stock_after_milli,unit,actor,actor_initials) VALUES(?,?,?,?,?,?,?,?)').run('bad',a.id,'in',1000,2000,'Bogen','fake','XX'));
 assert.equal(s.sql.prepare('SELECT stock_milli FROM materials WHERE id=?').get(a.id).stock_milli,0);
 assert.equal(s.sql.prepare('SELECT COUNT(*) n FROM material_movements').get().n,0);
 s.sql.close();
});
test('public material demo uses only examples, denies API and keeps network disabled; timeline links to module',async()=>{
 const r=await demo.fetch(req('/materials'));assert.equal(r.status,200);const h=await r.text();
 assert.match(h,/ÖFFENTLICHE DESIGNVORSCHAU/);assert.match(h,/Musterpapier/);assert.match(h,/const DEMO=true/);assert.match(h,/Warenbewegungen/);
 assert.match(r.headers.get('content-security-policy'),/connect-src 'none'/);
 assert.equal((await demo.fetch(req(base))).status,404);
 assert.equal((await demo.fetch(req('/materials','POST',{}))).status,405);
 for(const html of [h,materialHtml(false)])assert.doesNotThrow(()=>new Function(html.split('<script>')[1].split('</script>')[0]));
 assert.match(productionPreview21Html,/href="\/materials"/);assert.match(productionPreview21Html,/dark-timeline/);
});

test('browser validation source matches backend and is independent of bundler function serialization',()=>{
 const expected=[CATEGORIES,UNITS,WHOLE_UNITS,MAX_MILLI].map((v,i)=>'const '+['CATEGORIES','UNITS','WHOLE_UNITS','MAX_MILLI'][i]+'='+JSON.stringify(v)+';').join('\n')+'\n'+[cleanText,toMilli,validateArticle,validateMovement].map(f=>f.toString()).join('\n');
 assert.equal(materialModelScript,expected);
 assert.doesNotMatch(materialHtml(true),/\b__name\(/);
});
