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

// Regression from authenticated live test: the comment container is detached when
// commentsPanel() starts its first fetch. Explicitly carry that node until render.
test('first opening a job detail paints asynchronously fetched comments without a second render',async()=>{
 const source=html.split('<script>')[1].split('</script>')[0];
 const section=source.slice(source.indexOf('function commentsPanel(j)'),source.indexOf('async function postComment'));
 const dateSource=source.slice(source.indexOf('function stepTime(value)'),source.indexOf('function commentsPanel(j)'));
 function el(tag,cls,txt=''){
  return {tag,cls,textContent:txt,children:[],isConnected:false,append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},setAttribute(){}};
 }
 let resolveFetch,called=0;
 const fetch=()=>{called++;return new Promise(resolve=>{resolveFetch=resolve})};
 // document lookup intentionally returns null while building the detached panel.
 const document={getElementById:()=>null};
 const factory=new Function('el','document','fetch',`var detailId="TEST-001",canComment=false,commentCache=new Map(),commentRequestVersions=new Map();${dateSource}\n${section}\nreturn {commentsPanel,loadComments}`);
 const {commentsPanel}=factory(el,document,fetch);
 const panel=commentsPanel({id:'TEST-001'}),feed=panel.children[1];
 assert.equal(called,1);
 assert.match(feed.children[0].textContent,/werden geladen/);
 feed.isConnected=true;
 resolveFetch({ok:true,json:async()=>({comments:[{actor_initials:'AW',created_at:'2026-12-19 22:48:11',message:'Persistierter Testkommentar'}]})});
 await new Promise(resolve=>setImmediate(resolve));
 const flatten=node=>[node.textContent,...node.children.flatMap(flatten)].join(' ');
 assert.match(flatten(feed),/Persistierter Testkommentar/);
 assert.match(flatten(feed),/23:48/);
 // Opening again refreshes the cache, preserving the previous display in the meantime.
 const again=commentsPanel({id:'TEST-001'}).children[1];again.isConnected=true;
 assert.equal(called,2);assert.match(flatten(again),/Persistierter Testkommentar/);
 resolveFetch({ok:true,json:async()=>({comments:[{actor_initials:'AW',created_at:'2026-12-19 22:49:11',message:'Aktualisierter Testkommentar'}]})});
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(flatten(again),/Aktualisierter Testkommentar/);
});
test('finishing timestamps are in German local time including summer time; open circle is empty',()=>{
 const source=html.split('<script>')[1].split('</script>')[0];
 const code=source.slice(source.indexOf('function stepTime(value)'),source.indexOf('function commentDate(value)'));
 const stepTime=new Function(code+'\nreturn stepTime')();
 assert.equal(stepTime('2026-12-19 22:47:00'),'23:47');
 assert.equal(stepTime('2026-07-01T10:15:00Z'),'12:15');
 assert.equal(stepTime('invalid'),'');
 assert.ok(source.includes('done?"✓":""'));
});
test('timeline shows actual due date and separately labeled FIX badge for fixed orders',()=>{
 const source=html.split('<script>')[1].split('</script>')[0];
 const code=source.slice(source.indexOf('function timelineBar(j)'),source.indexOf('function showJobDetail(id)'));
 function el(tag,cls,text=''){return {tag,cls,text,children:[],style:{setProperty(){}},setAttribute(){},append(...nodes){this.children.push(...nodes)}}}
 const bar=new Function('el','state','tint',code+'\nreturn timelineBar')(el,()=>[],()=>['#fff','#222','Überfällig']);
 const flatten=node=>[node,...node.children.flatMap(flatten)];
 const j={id:'TEST',fixed:true,dueDate:'2026-12-18'};
 const nodes=flatten(bar(j));
 assert.equal(nodes.find(x=>x.cls==='timeline-job-due').text,'Fällig 18.12. · Überfällig');
 assert.equal(nodes.find(x=>x.cls==='timeline-job-fix').text,'FIX');
 assert.ok(!flatten(bar({...j,fixed:false})).some(x=>x.cls==='timeline-job-fix'));
});
test('clean dark order detail prioritizes customer and product, preserves metadata and authorized controls',()=>{
 const source=html.split('<script>')[1].split('</script>')[0];
 const fragment=source.slice(source.indexOf('function card(j,detail=false)'),source.indexOf('function monday(now)'));
 const element=(tag,cls,txt='')=>({tag,cls,textContent:txt,children:[],dataset:{},style:{setProperty(){}},append(...nodes){this.children.push(...nodes)},prepend(...nodes){this.children.unshift(...nodes)},setAttribute(){}});
 const maker=new Function('el','tint','state','meta','fmt','parse','finishing','canCheck','isAdmin','toggleStep','openEditor','stepTime',fragment+'\nreturn card');
 const make=(canCheck,isAdmin)=>maker(element,()=>['#fff','#222','Heute'],()=>['#eee','#111'],(parent,label,value)=>parent.append(element('div','meta',label+' '+value)),s=>s,s=>s,new Map(),canCheck,isAdmin,()=>{},()=>{},()=>{});
 const j={id:'JOB-42',dueDate:'2026-12-22',date:'2026-12-21',fixed:true,status:'In Produktion',customer:'Muster',product:'Flyer',quantity:600,machine:'Iridesse',steps:['Schneiden','Falzen'],hint:'Wichtig',notes:'Notiz'};
 const all=(n)=>[n,...n.children.flatMap(all)];
 const root=make(true,true)(j,true),detail=all(root);
 const content=root.children.find(n=>n.cls==='jobbody');
 assert.deepEqual(content.children.slice(0,4).map(n=>n.cls),['customer','productline','jobtop','details']);
 assert.ok(!detail.some(n=>n.cls==='jobid'));
 assert.ok(detail.some(n=>n.cls==='status'&&n.textContent==='In Produktion'));
 assert.ok(detail.some(n=>n.cls==='due fixed'&&n.textContent.includes('2026-12-22')&&n.textContent.includes('FIX')));
 assert.ok(detail.some(n=>n.cls==='detail-meta-grid'));
 assert.ok(all(make(true,true)({...j,dueDate:null,fixed:false},true)).some(n=>n.cls==='due'&&n.textContent==='Kein Liefertermin'));
 assert.match(html,/#jobDialog \.detail-job \.status,#jobDialog \.detail-job \.due\{position:static;display:flex;[^}]*margin:0/);
 assert.ok(detail.some(n=>n.cls==='meta'&&n.textContent.includes('Planungstag')));
 assert.equal(detail.filter(n=>n.cls==='step').length,2);
 assert.ok(detail.some(n=>n.cls==='editlink'));
 assert.ok(detail.some(n=>n.cls==='hint'));
 assert.ok(detail.some(n=>n.cls==='note detail-note'));
 const display=all(make(false,false)(j,true));
 assert.ok(display.filter(n=>n.cls==='step').every(n=>n.disabled));
 assert.ok(!display.some(n=>n.cls==='editlink'));
 assert.ok(all(make(true,true)(j)).some(n=>n.cls==='jobid'));
 assert.match(html,/#jobDialog,#editDialog\{color-scheme:dark/);
 assert.match(html,/#jobDialog \.detail-title\{position:sticky/);
 assert.match(html,/body\.append\(card\(j,true\)\)/);
 assert.match(html,/#jobDialog \.detail-job \.jobtop\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(html,/#jobDialog \.detail-meta-grid \.meta\{[^}]*background:none/);
 assert.match(html,/#jobDialog \.comment-content\{background:transparent;border:0/);
 assert.match(source,/header\.append\(el\("strong","",c\.actor_initials/);
});
