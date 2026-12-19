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
 for(const name of ['0001_initial','0002_preview21','0003_job_comments','0004_materials','0005_material_details','0006_purchasing','0007_purchase_groups'])sql.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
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

test('additive material migration preserves pre-existing stock, revision and historical movement',()=>{
 const sql=new DatabaseSync(':memory:');
 try{
  sql.exec('PRAGMA foreign_keys=ON');
  for(const name of ['0001_initial','0002_preview21','0003_job_comments','0004_materials'])sql.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
  sql.prepare('INSERT INTO materials(id,sku,name,category,location,unit,minimum_milli,updated_by) VALUES(?,?,?,?,?,?,?,?)').run('legacy-id','P-1','Papier','Papier','A','Bogen',200000,'a@example.test');
  sql.prepare('INSERT INTO material_movements(id,material_id,direction,quantity_milli,stock_after_milli,unit,actor,actor_initials) VALUES(?,?,?,?,?,?,?,?)').run('legacy-move','legacy-id','in',500000,500000,'Bogen','a@example.test','AW');
  sql.exec(readFileSync(new URL('../migrations/0005_material_details.sql',import.meta.url),'utf8'));
  const a=sql.prepare('SELECT * FROM materials').get(),m=sql.prepare('SELECT * FROM material_movements').get();
  assert.equal(a.stock_milli,500000);assert.equal(a.revision,2);assert.equal(a.sku,'P-1');assert.equal(a.manufacturer,'');assert.equal(a.grammage,null);
  assert.equal(m.id,'legacy-move');assert.equal(m.kind,'regular');assert.equal(m.quantity_milli,500000);assert.equal(m.counted_milli,null);assert.equal(m.reference,'');
  assert.throws(()=>sql.exec("DELETE FROM material_movements"));
 }finally{sql.close()}
});
test('print-specific master fields persist, are validated and are retained by legacy editors',async()=>{
 const s=setup();
 const a=await s.create({...article,manufacturer:'Muster Papier AG',format:'320 × 450 mm',grammage:'135',notes:'Matt, Laufrichtung prüfen'}),p=base+'/'+a.id;
 assert.equal(a.manufacturer,'Muster Papier AG');assert.equal(a.format,'320 × 450 mm');assert.equal(a.grammage,135);assert.equal(a.notes,'Matt, Laufrichtung prüfen');
 for(const data of [{grammage:'0'},{grammage:'2001'},{grammage:'135.5'},{grammage:'blau'},{manufacturer:'x'.repeat(101)},{format:'x'.repeat(101)},{notes:'x'.repeat(401)}])
  assert.equal((await s.call(p,'PUT',{...article,...data,revision:1})).status,422);
 const legacy=await s.call(p,'PUT',{...article,name:'Geänderter Artikel',revision:1});assert.equal(legacy.status,200);assert.equal(legacy.material.grammage,135);assert.equal(legacy.material.format,'320 × 450 mm');
 const clear=await s.call(p,'PUT',{...article,grammage:'',manufacturer:'',format:'',notes:'',revision:2});assert.equal(clear.status,200);assert.equal(clear.material.grammage,null);assert.equal(clear.material.manufacturer,'');
 s.sql.close();
});
test('administrator inventory counts book only the difference and store correction reason and reference',async()=>{
 const s=setup(),a=await s.create(),p=base+'/'+a.id+'/movements';
 const stock=await s.call(p,'POST',{direction:'in',quantity:'500',revision:1,reference:'LS-123'},'user');assert.equal(stock.status,201);
 const lower=await s.call(p,'POST',{direction:'count',quantity:'450',note:'Inventur Dezember',reference:'INV-01',revision:2});assert.equal(lower.status,201,JSON.stringify(lower));assert.equal(lower.material.stock_milli,450000);assert.equal(lower.material.revision,3);
 const higher=await s.call(p,'POST',{direction:'count',quantity:'470',note:'Nachzählung',revision:3});assert.equal(higher.status,201);assert.equal(higher.material.stock_milli,470000);
 const zero=await s.call(p,'POST',{direction:'count',quantity:'0',note:'Bestand nicht mehr vorhanden',revision:4});assert.equal(zero.status,201);assert.equal(zero.material.stock_milli,0);
 const history=await s.call(p);
 assert.deepEqual(history.movements.map(x=>[x.kind,x.direction,x.quantity_milli,x.stock_after_milli,x.counted_milli]),[
  ['inventory','out',470000,0,0],['inventory','in',20000,470000,470000],['inventory','out',50000,450000,450000],['regular','in',500000,500000,null]
 ]);
 assert.equal(history.movements[2].reference,'INV-01');assert.equal(history.movements[2].note,'Inventur Dezember');assert.equal(history.movements[2].actor_initials,'AW');assert.equal(history.movements[3].reference,'LS-123');
 s.sql.close();
});
test('inventory corrections are admin-only, require a reason and reject stale/invalid counts',async()=>{
 const s=setup(),a=await s.create(),p=base+'/'+a.id+'/movements';
 const count={direction:'count',quantity:'100',note:'Inventur',revision:1};
 for(const role of ['user','display'])assert.equal((await s.call(p,'POST',count,role)).status,403);
 for(const data of [{note:''},{note:'  '},{quantity:'1.2'},{quantity:'-1'},{quantity:'1000000001'},{reference:'x'.repeat(101)}])
  assert.equal((await s.call(p,'POST',{...count,...data})).status,422,JSON.stringify(data));
 assert.equal((await s.call(p,'POST',{...count,revision:2})).status,409);
 assert.equal((await s.call(p,'GET')).movements.length,0);
 const ordinary=await s.call(p,'POST',{direction:'in',quantity:'1',revision:1,kind:'inventory',counted_milli:100000},'user');
 assert.equal(ordinary.status,201);assert.equal((await s.call(p,'GET')).movements[0].kind,'regular');
 s.sql.close();
});
test('inventory without discrepancy is explicitly unchanged and records no false movement',async()=>{
 const s=setup(),a=await s.create({...article,unit:'m',minimum:'2.5'}),p=base+'/'+a.id+'/movements';
 const zero=await s.call(p,'POST',{direction:'count',quantity:'0',note:'Leer gezählt',revision:1});
 assert.equal(zero.status,200);assert.equal(zero.unchanged,true);assert.equal(zero.material.revision,1);
 const r=await s.call(p,'POST',{direction:'count',quantity:'1.234',note:'Nachgemessen',revision:1});
 assert.equal(r.status,201);assert.equal(r.material.stock_milli,1234);
 const same=await s.call(p,'POST',{direction:'count',quantity:'1.234',note:'Nachgezählt',revision:2});
 assert.equal(same.status,200);assert.equal(same.unchanged,true);assert.equal(same.material.revision,2);
 assert.equal((await s.call(p,'GET')).movements.length,1);
 s.sql.close();
});
test('public demo exposes print metadata, inventory corrections, reference and shortage UI',async()=>{
 const h=materialHtml(true);
 for(const marker of ['Grammatur (g/m²','Hersteller / Marke','Inventurkorrektur','Gezählter Ist-Bestand','Fehlmenge zum Mindestbestand','Beleg / Auftragsnummer','Korrekturgrund (Pflichtfeld)'])assert.ok(h.includes(marker),marker);
 assert.doesNotThrow(()=>new Function(h.split('<script>')[1].split('</script>')[0]));
});
