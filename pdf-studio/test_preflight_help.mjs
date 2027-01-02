import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lights,remedy,groupFindings} from './web/preflight_help.mjs';
const report={pages:[{boxes:{TrimBox:{source:'defined'}}}],preflight:{settings:{bleed_mm:3,tac_limit:280}}};
const path=code=>remedy({code,page:1},report)[2];
test('traffic light priority follows profile severity independently of the correction',()=>{
 assert.deepEqual(Object.keys(lights).sort((a,b)=>lights[a].rank-lights[b].rank),['error','warning','info']);
 for(const severity of Object.keys(lights))assert.equal(remedy({severity,code:'RGB_COLOR',page:1},report)[2],'rgb');
 assert.equal(path('NOMINAL_TAC_HIGH'),'limit');
 assert.equal(path('ICC_OUTPUT_INTENT_MISSING'),'intent');
});
test('no automated substitution or invented resolution, no mirroring without TrimBox',()=>{
 for(const code of ['FONT_NOT_EMBEDDED','LOW_IMAGE_RESOLUTION','PDFX_NOT_VERIFIED'])assert.equal(path(code),undefined);
 assert.equal(path('BLEEDBOX_MISSING'),'mirror');
 assert.equal(remedy({code:'BLEEDBOX_MISSING',page:1},{...report,pages:[{}]})[2],'define');
 assert.equal(path('FORMAT_OUTSIDE_TOLERANCE'),'target');
});
test('show distinct findings per page with repeated hits grouped',()=>{
 const f={code:'FONT_NOT_EMBEDDED',severity:'error',page:1,font:'a'};
 assert.deepEqual(groupFindings([f,f,{...f,font:'b'},{...f,page:2}]).map(x=>x.occurrences),[2,1,1]);
 assert.equal(path('TRIMBOX_MISSING'),'define');
});

import {sheetSources,withoutBleed,sheetCopy} from './web/preflight_help.mjs';
const pages=[1,2,3,4].map(page=>({page,boxes:{TrimBox:{source:page===2?'defined':'default:CropBox'},BleedBox:{source:'defined'}},bleed_box_margins_mm_pdf_left_bottom_right_top:['3','3','3','3']}));
test('use just the requested fronts, backs, ranges, inserts and covers',()=>{
 const inspect=o=>sheetSources({pages},{bleed_mm:3,...o});
 assert.deepEqual(inspect({page:2}),{missing:[],short:[]});
 assert.deepEqual(inspect({page:2,back_page:3}).short,[3]);
 assert.deepEqual(inspect({start_page:2,end_page:3,cover:{pages:[1,4],bleed_mm:0}}).missing.map(p=>p.page),[3,1,4]);
 assert.deepEqual(inspect({slots:[{page:1,back_page:3},{page:1},{page:null}],duplex:true}).short,[1,3]);
 assert.deepEqual(inspect({jobs:[{page:2,bleed_mm:4},{page:4,bleed_mm:0}]}).short,[2]);
 assert.throws(()=>inspect({page:5}));
});
test('zero bleed overrides are scoped to one calculation',()=>{
 const original={bleed_mm:'3',cover:{bleed_mm:'3'},jobs:[{bleed_mm:'1'}]};
 const applied=withoutBleed(original);
 assert.deepEqual([applied.bleed_mm,applied.cover.bleed_mm,applied.jobs[0].bleed_mm],['0','0','0']);
 assert.equal(original.jobs[0].bleed_mm,'1');
});
test('working copy only touches missing pages, uses one request pair for full document',async()=>{
 const selected=[];
 const send=async(stage,params,file)=>{
   if(stage==='edit-plan'){
     selected.push(JSON.parse(params.get('options')).page);
     return Response.json({token:'ok'});
   }
   assert.equal(params.get('token'),'ok');
   assert.equal(params.get('approve'),'1');
   return new Response(new Blob([file,'x'],{type:'application/pdf'}));
 };
 const file=new Blob(['original']);
 const d=await sheetCopy(file,{pages},[pages[0],pages[2]],null,send);
 assert.deepEqual(selected,[1,3]);
 assert.equal(await d.file.text(),'originalxx');
 assert.equal(await file.text(),'original');
 await sheetCopy(file,{pages},pages,null,send);
 assert.equal(selected.at(-1),0);
});
import {reviewText,resultEntry} from './web/preflight_help.mjs';
test('report grouped counts and keep partial results explicit',()=>{
 const make=(codes,report_truncated=false)=>({preflight:{profile:'offset',report_truncated,findings:codes.map(code=>({page:1,severity:'error',code}))}});
 assert.match(reviewText(make(['a','a','b']),make(['a'])),/2 → 1/);
 assert.doesNotMatch(reviewText(make(['a','a','b']),make(['a'],true)),/→/);
 assert.match(reviewText(null,{}),/geometrie/i);
});
test('offer real tool shortcuts for supported artwork',()=>{
 assert.equal(remedy({code:'SPOT_COLOR',family:'Separation:/CutContour'},report)[2],'cut');
 assert.equal(remedy({code:'LOW_IMAGE_RESOLUTION',corners_pdf:[[1,2]],ppi:[150,150],minimum_ppi:300},report)[2],'image');
});

test('read the expected output only and reject damaged downloads',async()=>{
 const data=Buffer.from('UEsDBBQAAAAIABKTnl060mbSCwAAAAkAAAANAAAAY29ycmVjdGVkLnBkZlMNcHHTLUktLgEAUEsDBBQAAAAIABKTnl1Dv6ajBAAAAAIAAAAKAAAAb3RoZXIuanNvbquuBQBQSwECFAMUAAAACAASk55dOtJm0gsAAAAJAAAADQAAAAAAAAAAAAAAgAEAAAAAY29ycmVjdGVkLnBkZlBLAQIUAxQAAAAIABKTnl1Dv6ajBAAAAAIAAAAKAAAAAAAAAAAAAACAATYAAABvdGhlci5qc29uUEsFBgAAAAACAAIAcwAAAGIAAAAAAA==','base64');
 assert.equal(await (await resultEntry(new Blob([data]),'corrected.pdf')).text(),'%PDF-test');
 await assert.rejects(resultEntry(new Blob([data]),'imposed.pdf'));
 data[46]^=1;
 await assert.rejects(resultEntry(new Blob([data]),'corrected.pdf'));
 await assert.rejects(resultEntry(new Blob(['bad']),'corrected.pdf'));
});
import {operatorTasks,taskTitle} from './web/preflight_help.mjs';
test('operator sees one task per issue and can reach every affected page',()=>{
 const trim={severity:'error',page:1,code:'TRIMBOX_MISSING'};
 const font={severity:'error',page:1,code:'FONT_NOT_EMBEDDED',font:'/Helvetica'};
 const tasks=operatorTasks(groupFindings([font,trim,{...trim,page:2},font,{...font,font:'/Bold'}]));
 assert.deepEqual(tasks.map(t=>t.count),[2,2,1]);
 assert.deepEqual(tasks[0].entries.map(f=>f.page),[1,2]);
 assert.equal(taskTitle(tasks[0].entries[0]),'Endformat fehlt');
 assert.match(taskTitle(tasks[1].entries[0]),/Helvetica/);
});
import {documentFacts,bleedSizes} from './web/preflight_help.mjs';
test('page-specific dimensions and document-wide resources remain separate',()=>{
 const box={source:'defined',size_mm:[210,297]};
 const p={boxes:{MediaBox:box,TrimBox:box,CropBox:box,BleedBox:box},issues:[],rotation:90,bleed_box_margins_mm_pdf_left_bottom_right_top:[2,1,4,3]};
 const q={...p,boxes:{...p.boxes,TrimBox:{...box,source:'default:CropBox'}}};
 const report={pages:[p,q],page_count:2,pdf_version:'1.6',preflight:{fonts:[{name:'/Sans',embedding:'embedded'},{name:'/Sans',embedding:'not_embedded'}],images:[{ppi:[300,180]}],findings:[],output_intents:[],colors:{DeviceCMYK:5,'Separation:/CutContour':2}}};
 const a=documentFacts(report,1),b=documentFacts(report,2);
 assert.match(a.header,/variieren/);
 assert.equal(Object.fromEntries(a.pageRows).Beschnitt,'1 / 2 / 3 / 4 mm (L/O/R/U)');
 assert.equal(Object.fromEntries(b.pageRows).Endformat,'TrimBox fehlt');
 const all=Object.fromEntries(a.rows);
 assert.equal(all.Sonderfarben,'CutContour');
 assert.match(all.Schriften,/1 nicht eingebettet/);
 assert.match(all.Bilder,/180 ppi/);
 assert.deepEqual(a.rows,b.rows);
 assert.deepEqual(documentFacts({...report,preflight:null},2).rows,[]);
});
test('bleed preview respects rotation, origin and unit',()=>{
 const original=[-10,0,62,144],larger=[-46,-36,98,180];
 const sizes=Object.fromEntries(bleedSizes({trim_pdf:original,old_media_pdf:original,new_media_pdf:larger,new_crop_pdf:larger,new_bleed_pdf:larger,rotation:90,user_unit:2}));
 assert.equal(sizes.Medienformat,'101,6 × 50,8 mm → 152,4 × 101,6 mm');
 assert.equal(sizes.BleedBox,'152,4 × 101,6 mm');
});

test('preflight 8 routes risky marks to review and distinguishes tagged RGB',()=>{
 assert.equal(path('WHITE_OVERPRINT'),'white');
 assert.equal(path('HAIRLINE'),'hair');
 assert.equal(path('EDGE_INTERRUPTED'),'edge');
 assert.equal(remedy({page:1,code:'RGB_COLOR',family:'ICCBased/RGB'},report)[2],'icc');
});
