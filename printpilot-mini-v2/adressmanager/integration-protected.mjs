// Real browser + actual isolated Worker + fictional XLSX. No external traffic.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {TEST_HOST,TEST_MARKER} from '../src/test-worker-21.js';
import worker from './dist-protected/worker-entry.mjs';
const origin='https://'+TEST_HOST;
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
const dir=new URL('../migrations/',import.meta.url);
for(const file of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(file,dir),'utf8'));
for(const file of ['v21-test-seed.sql','v21-test-user-modules.sql','v21-test-periodicals.sql','v21-test-personnel.sql','v21-test-comment-reads.sql','v21-test-machine-planning.sql'])sql.exec(readFileSync(new URL('../scripts/'+file,import.meta.url),'utf8'));
sql.exec("INSERT INTO users(email,role,initials) VALUES('staff@example.test','user','ST'); UPDATE test_module_config SET adressmanager=1; INSERT INTO test_user_module_grants(email,adressmanager,updated_by) VALUES ('staff@example.test',1,'test')");
const db={prepare(source){let args=[];const stmt=sql.prepare(source);return {bind(...values){args=values;return this},async first(){return stmt.get(...args)||null},async all(){return {results:stmt.all(...args)}},async run(){return {meta:{changes:Number(stmt.run(...args).changes)}}}}}};
const env={DB:db,PRINTPILOT_TEST_ENV:TEST_MARKER};
const ctx={access:{async getIdentity(){return {email:'staff@example.test'}}}};
const browser=await chromium.launch({headless:true,...(process.env.PP_CHROMIUM_PATH?{executablePath:process.env.PP_CHROMIUM_PATH}:{})});
try{
 const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
 const page=await context.newPage(),requests=[],errors=[];
 page.on('pageerror',e=>errors.push(e.name));
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());requests.push({origin:u.origin,path:u.pathname,method:req.method(),body:req.postData()});
  if(u.origin!==origin)return route.abort();
  const response=await worker.fetch(new Request(u,{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()??undefined}),env,ctx);
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 await page.goto(origin+'/adressmanager/');
 await page.getByRole('heading',{name:'AdressManager',exact:true}).waitFor();
 assert.equal(await page.getByRole('link',{name:'‹ PrintPilot'}).getAttribute('href'),'/');
 const headers=['Land','PLZ','Ort','Straße','Hausnummer','Name'],rows=[['DE','67000','Musterstadt','Teststraße','10','FICTITIOUS_B'],['DE','67000','Musterstadt','Teststraße','1','FICTITIOUS_A']];
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([headers,...rows]),'Test');
 await page.locator('.am-welcome input[type=file]').setInputFiles({name:'fictional.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'}))});
 await page.getByRole('button',{name:'Schritt 5: Export'}).click();
 await page.getByRole('checkbox',{name:/Dieses Mailing benötigt keine GiroCodes/}).check();
 await page.getByText('Export freigegeben').waitFor();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/Produktionspaket.*herunterladen/}).click()]);
 const zip=await JSZip.loadAsync(await readFile(await download.path()));
 const out=await zip.file('Variablen.txt').async('uint8array');
 assert.deepEqual(Array.from(out.slice(0,2)),[255,254]);const decoded=new TextDecoder('utf-16le').decode(out);
 assert.ok(decoded.indexOf('FICTITIOUS_A')<decoded.indexOf('FICTITIOUS_B'));
 assert.equal(JSON.parse(await zip.file('Produktionslauf.json').async('string')).recordCount,2);
 assert.ok(requests.every(r=>r.origin===origin&&r.method==='GET'&&!r.body&&!r.path.includes('FICTITIOUS')));
 assert.ok(requests.some(r=>r.path==='/api/v2/adressmanager/access'));
 // Protected helper is a local download, not a server-side data transfer.
 const helper=await worker.fetch(new Request(origin+'/adressmanager/AdressManager_InDesign.jsx'),env,ctx);assert.equal(helper.status,200);assert.match(helper.headers.get('content-disposition'),/attachment/);
 sql.exec("UPDATE test_user_module_grants SET adressmanager=0 WHERE email='staff@example.test'");
 await page.waitForURL(origin+'/adressmanager/locked',{timeout:20000});
 assert.ok(!(await page.locator('body').innerText()).includes('FICTITIOUS'));
 assert.deepEqual(errors,[]);
 console.log('PASS: protected Worker + Chromium, Excel import, local sort, ZIP/UTF-16LE export, no upload, InDesign helper, live entitlement revocation.');
 await context.close();
}finally{await browser.close();sql.close()}
