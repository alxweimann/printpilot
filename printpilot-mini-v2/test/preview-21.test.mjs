import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import {productionPreview21Html as html} from '../src/production-preview-21.js';

const identity={access:{getIdentity:async()=>({email:'tester@example.com'})}};
const DB={prepare(sql){return {
 bind(){return {first:async()=>({role:'admin'})}},
 all:async()=>({results:[]})
}}};
function request(path){return new Request('https://example.test'+path)}
test('preview is protected by Cloudflare Access',async()=>{
 assert.equal((await worker.fetch(request('/preview-21'),{DB},{})).status,403);
 assert.equal((await worker.fetch(request('/preview-21'),{DB},identity)).status,200);
});
test('existing 2.0 classic view remains available',async()=>{
 const r=await worker.fetch(request('/classic'),{DB},identity);
 assert.equal(r.status,200);
 assert.match(await r.text(),/Produktionsplanung/);
});
test('preview only writes dedicated finishing actions and escapes job text',()=>{
 assert.match(html,/api\/v2\/jobs/);
 assert.match(html,/api\/v2\/finishing/);
 assert.match(html,/X-Requested-With/);
 assert.match(html,/textContent/);
 const source=html.split('<script>')[1].split('</script>')[0];
 assert.doesNotThrow(()=>new Function(source));
});
test('2.1 board has notes, production hints, status and deadline indicators',()=>{
 for(const marker of ['HINWEIS','Weiterverarbeitung','Fällig:','workDiff','Heute','Morgen','Überfällig']) assert.ok(html.includes(marker),marker);
});

test('USER can read production preview but cannot edit jobs',async()=>{
 const db={prepare(sql){return {bind(){return this},async first(){if(sql.startsWith('SELECT role'))return {role:'user'};if(sql.startsWith('SELECT initials'))return {initials:'MW'};return null},async all(){return {results:[]}}}}};
 assert.equal((await worker.fetch(request('/preview-21'),{DB:db},identity)).status,200);
 const r=await worker.fetch(new Request('https://example.test/api/v2/jobs/X',{method:'PUT',headers:{'Content-Type':'application/json','X-Requested-With':'PrintPilotMini'},body:'{}'}),{DB:db},identity);
 assert.equal(r.status,403);
});
test('USER may change an existing processing step with audit but not unrelated fields',async()=>{
 const job={id:'X',steps:['Schneiden','Falzen'],date:'2026-12-19',status:'In Produktion'};
 let statements=[];
 const db={prepare(sql){let bound=[];return {
   bind(...args){bound=args;return this},
   async first(){if(sql.startsWith('SELECT role'))return {role:'user'};if(sql.startsWith('SELECT initials'))return {initials:'MW'};
     if(sql.startsWith('SELECT id,payload,archived FROM jobs'))return {id:'X',payload:JSON.stringify(job),archived:0};
     return null},
   async all(){return {results:[]}},
   get sql(){return sql},get bound(){return bound}
 }},async batch(items){statements=items;return [{meta:{changes:1}},{meta:{changes:1}}]}};
 const req=new Request('https://example.test/api/v2/jobs/X/steps/1',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'PrintPilotMini'},body:JSON.stringify({completed:true})});
 const r=await worker.fetch(req,{DB:db},identity);
 assert.equal(r.status,200,await r.text());
 assert.equal(statements.length,2);
 assert.match(statements[0].sql,/INSERT INTO finishing_steps/);
 assert.equal(statements[0].bound[0],'X');
 assert.equal(statements[0].bound[1],1);
 assert.equal(statements[0].bound[2],1);
 assert.equal(statements[0].bound[4],'MW');
 assert.match(statements[1].sql,/audit_log/);
});
