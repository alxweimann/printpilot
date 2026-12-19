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
test('preview avoids mutations and renders escaped job data via textContent',()=>{
 assert.match(html,/fetch\("\/api\/v2\/jobs"/);
 assert.doesNotMatch(html,/method\s*:\s*["'](?:POST|PUT|DELETE)/);
 assert.match(html,/textContent/);
 const source=html.split('<script>')[1].split('</script>')[0];
 assert.doesNotThrow(()=>new Function(source));
});
test('2.1 board has notes, production hints, status and deadline indicators',()=>{
 for(const marker of ['HINWEIS','Weiterverarbeitung','Fällig:','workDiff','Heute','Morgen','Überfällig']) assert.ok(html.includes(marker),marker);
});
