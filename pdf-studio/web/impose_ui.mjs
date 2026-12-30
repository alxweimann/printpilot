import {sheetSources,sheetCopy,withoutBleed} from './preflight_help.mjs';
import {machineEditor} from './machine_ui.mjs';
import {pressEditor,drawPress} from './press_ui.mjs';
import {reviewCopy,currentPDF,selectFile} from './app.js';
import {createManualEditor} from './manual_ui.mjs';
const $=id=>document.getElementById(id);
const ids=['imposePreset','imposeW','imposeH','imposeL','imposeT','imposeR','imposeB','imposeBleed','imposeGapX','imposeGapY','imposeMode','imposeRotation','imposeCols','imposeRows','imposeLimit','imposeWorkingCopy','imposeDuplex','imposeBackPage','imposeTurn','imposeOffsetX','imposeOffsetY','imposeSheetGrain','imposeProductGrain','imposeCrop','imposeReg','imposeMarkLength','imposeMarkOffset','imposeMarkColor','imposeMethod','imposeStart','imposeEnd','imposeStackHeight','imposeSlotOrder','imposeSheetOrder','bookQuantity','bookPadding','bookContentStock','bookGrain','bookCreepMode','bookCreepMax','bookCaliper','bookCover','bookC1','bookC2','bookC3','bookC4','bookCoverStock','bookCoverCaliper','bookCoverW','bookCoverH','bookCoverL','bookCoverT','bookCoverR','bookCoverB','bookCoverBleed','bookCoverRotation','bookCoverGrain','bookCoverLimit','foldPreset','foldQuantity','foldPadding','bindType','bindSection','bindSections','bindQuantity','bindPadding','bindContentStock','bindGrain','bindSpineMode','bindSpine','bindCaliper','bindSpineExtra','bindCover','bindCoverFront','bindCoverBack','bindCoverStock','bindCoverW','bindCoverH','bindCoverL','bindCoverT','bindCoverR','bindCoverB','bindCoverBleed','bindCoverRotation','bindCoverGrain','bindCoverLimit'];
let draft=null,busy=false,url=null,identity=null;let gangJobs=[];
const number=v=>Number(v).toLocaleString('de-DE',{maximumFractionDigits:2});
function status(message,error=false){$('imposeStatus').textContent=message;$('imposeStatus').classList.toggle('error',error);}
const gangMode=()=>$('imposeMethod').value==='gang';const bookletMode=()=>$('imposeMethod').value==='booklet';
const foldMode=()=>$('imposeMethod').value==='fold_signature';
const bindMode=()=>$('imposeMethod').value==='binding';
const manualMode=()=>$('imposeMethod').value==='manual';
const manualEditor=createManualEditor({currentPDF,onChange:()=>reset()});
const press=pressEditor(reset);
const machine=machineEditor(press,reset);
const palette=['#b8d7e8','#d9c6ed','#d5e8ca','#f0cbb9','#e9dca8','#c4e0df','#dfaab9','#c9cce9'];
function defaultJob(i,page=1,name='Auftrag '+i,back=page+1){return {name,page,back_page:back,quantity:100,bleed_mm:'',rotation:'',grain:'any'};}
function renderJobs(){
 const host=$('gangJobs'),duplex=$('imposeDuplex').value==='separate';host.replaceChildren();
 const field=(label,key,j,type='number',cfg={})=>{const box=document.createElement('label');box.textContent=label;let input;
  if(type==='select'){input=document.createElement('select');for(const [v,t] of cfg.options)input.append(new Option(t,v));}
  else{input=document.createElement('input');input.type=type;for(const [k,v] of Object.entries(cfg))input[k]=v;}
  input.value=j[key]??'';input.disabled=busy;
  input.addEventListener('change',()=>{j[key]=type==='number'&&key!=='bleed_mm'?Number(input.value):input.value;reset();});box.append(input);return box;};
 gangJobs.forEach((j,i)=>{const row=document.createElement('div');row.className='gang-row';const title=document.createElement('div');title.className='gang-title';const label=document.createElement('strong');label.textContent='Auftrag '+(i+1);const remove=document.createElement('button');remove.type='button';remove.textContent='Entfernen';remove.disabled=busy;remove.addEventListener('click',()=>{gangJobs.splice(i,1);renderJobs();reset();});title.append(label,remove);row.append(title,field('Name','name',j,'text',{maxLength:80,required:true}));
 const a=document.createElement('div');a.className='dimensions';a.append(field('PDF-Seite','page',j,'number',{min:1,max:currentPDF().report?.page_count||1000,step:1,required:true}),field('Auflage','quantity',j,'number',{min:1,max:1000000,step:1,required:true}));row.append(a);
 if(duplex)row.append(field('Rückseite (PDF-Seite)','back_page',j,'number',{min:1,max:currentPDF().report?.page_count||1000,step:1,required:true}));
 const b=document.createElement('div');b.className='dimensions';b.append(field('Beschnitt (mm)','bleed_mm',j,'number',{min:0,max:30,step:.01,placeholder:'Standard'}),field('Drehung','rotation',j,'select',{options:[['','Standard'],['auto','0° / 90°'],['0','0°'],['90','90°']]}));row.append(b,field('Nutzenlaufrichtung','grain',j,'select',{options:[['any','Beliebig'],['width','Parallel Breite'],['height','Parallel Höhe']]}));host.append(row);
 });
 $('gangAddJob').disabled=busy||gangJobs.length>=24;
}
function ensureJobs(){if(gangMode()&&!gangJobs.length&&currentPDF().report){const n=currentPDF().report.page_count;gangJobs=[defaultJob(1,1)];if(n>1)gangJobs.push(defaultJob(2,2));renderJobs();}}
function readJobs(){if(!gangJobs.length)throw Error('Mindestens einen Auftrag anlegen.');for(const input of $('gangJobs').querySelectorAll('input,select'))if(!input.checkValidity())throw Error('Ungültiger Wert in der Auftragsliste.');
 return gangJobs.map(j=>{const o={name:j.name,page:j.page,quantity:j.quantity,grain:j.grain};if($('imposeDuplex').value==='separate')o.back_page=j.back_page;if(j.bleed_mm!=='')o.bleed_mm=j.bleed_mm;if(j.rotation)o.rotation=j.rotation;return o;});}
function importControls(){$('gangImport').disabled=busy||$('gangImportFiles').files.length<2||$('gangImportFiles').files.length>24||!$('gangImportApprove').checked;$('gangImportFiles').disabled=busy;$('gangImportApprove').disabled=busy;}
function controls(){press.controls(busy);machine.controls(busy);const {file,report,page}=currentPDF(),grid=$('imposeMode').value==='grid',cut=$('imposeMethod').value==='cut_stack',gang=gangMode(),book=bookletMode(),fold=foldMode(),bind=bindMode(),manual=manualMode();if(book||fold||bind)$('imposeDuplex').value='separate';if((cut||gang||manual)&&$('imposeDuplex').value==='shared'){$('imposeDuplex').value='separate';renderJobs();}const duplex=$('imposeDuplex').value;for(const id of ids)$(id).disabled=busy;
  $('imposeManualFields').hidden=!manual;$('imposeCutFields').hidden=!cut;$('imposeRangeFields').hidden=!(cut||book||fold||bind);$('imposeBindingFields').hidden=!bind;$('bindSection').options[0].disabled=$('bindType').value==='sewn';if($('bindType').value==='sewn'&&$('bindSection').value==='2')$('bindSection').value='4';$('bindCoverFields').hidden=!$('bindCover').checked;$('bindSpineManual').hidden=$('bindSpineMode').value!=='manual';$('bindSpineEstimate').hidden=$('bindSpineMode').value!=='caliper';$('imposeFoldFields').hidden=!fold;$('imposeBookletFields').hidden=!book;$('imposeImportWrap').hidden=!(gang||book||bind);$('bindImportNote').hidden=!bind;$('imposeDuplexWrap').hidden=book||fold||bind;$('bookCoverFields').hidden=!$('bookCover').checked;$('bookCreepMaxWrap').hidden=$('bookCreepMode').value!=='max';$('bookCaliperWrap').hidden=$('bookCreepMode').value!=='caliper';$('bookCoverCaliperWrap').hidden=$('bookCreepMode').value!=='caliper';$('imposeSheetLabel').textContent=bind?'Bogenformat Inhalt':book?'Bogenformat Inhalt / Selfcover':'Bogenformat';$('imposeDuplex').options[2].disabled=cut||gang||manual;$('imposeBackPageWrap').hidden=cut||gang||book||fold||bind||manual;$('imposeGangFields').hidden=!gang;$('imposeProductGrainWrap').hidden=gang||book||fold||bind||manual;$('imposeMode').parentElement.hidden=gang||manual;$('imposeRotation').parentElement.hidden=manual;$('imposeStart').max=$('imposeEnd').max=report?.page_count||1000;$('imposeRotation').options[0].textContent=(cut||book||fold||bind)?'Automatisch · einheitliche Drehung':'0° / 90° gemischt';
  $('imposeDuplexNote').textContent=bind?'Wendeachse gemäß Druckmaschine wählen. Lagen nacheinander sammeln.':fold?'Wendeachse gemäß Druckmaschine wählen. Falzfolge bezieht sich auf das ungedrehte Modellraster.':book?'Wendeachse gemäß Druckmaschine wählen. Bundzuwachs und Register am gefalzten Muster prüfen.':gang?'Vorder- und Rückseite je Auftrag angeben.':cut?'Je zwei aufeinanderfolgende PDF-Seiten bilden einen Datensatz: Vorderseite, Rückseite. X positiv rechts, Y positiv oben.':'X positiv nach rechts, Y positiv nach oben auf dem Widerdruck. Gemeinsame Form: Raster und Nutzenlimit gelten pro Hälfte.';
  $('imposeDuplexFields').hidden=duplex==='single';$('imposeOffsets').hidden=duplex!=='separate';$('imposeCropFields').hidden=!$('imposeCrop').checked;$('imposeBackPage').max=report?.page_count||1000;$('imposeSide').disabled=busy;$('imposeGrid').hidden=!grid||gang||manual;$('imposeLimitWrap').hidden=grid||gang||manual;$('imposeRotation').options[0].disabled=grid&&!gang;if(grid&&!gang&&$('imposeRotation').value==='auto')$('imposeRotation').value='0';
  $('imposePlan').disabled=busy||!file||!report;$('imposePreview').disabled=busy||!draft;$('imposeApply').disabled=busy||!draft||!$('imposeApprove').checked;
  const g=report?.pages?.[page-1]?.boxes?.TrimBox;$('imposeSource').textContent=bind?(report?report.page_count+' PDF-Seiten · Buchblock':'PDF in Lesereihenfolge öffnen.'):fold?(report?report.page_count+' PDF-Seiten · Falzbogenmodell':'PDF in Lesereihenfolge öffnen.'):book?(report?report.page_count+' PDF-Seiten · Rückstichheftung':'PDF in Lesereihenfolge öffnen.'):gang?(report?report.page_count+' PDF-Seiten verfügbar':'PDF öffnen oder mehrere PDFs zusammenstellen.'):cut?(report?report.page_count+' PDF-Seiten · bereits personalisierte Druckdaten':'Mehrseitige personalisierte PDF öffnen.'):g?('Seite '+page+' · '+g.size_mm.map(number).join(' × ')+' mm'+(g.source==='defined'?'':' · TrimBox fehlt')) :'Aktuelle PDF-Seite als Nutzen.';ensureJobs();importControls();for(const n of $('gangJobs').querySelectorAll('input,select,button'))n.disabled=busy;$('gangAddJob').disabled=busy||gangJobs.length>=24;if(manual)manualEditor.refresh(busy);sheetAdvice();
  $('saveSheet').disabled=busy||!draft;
  $('bleedCaption').textContent=draft?.zero?'Vorgabe (Bogen ohne Beschnitt)':'Beschnitt je Seite (mm)';
  $('imposePlan').hidden=!$('sheetHelp').hidden||!!draft;
  $('imposePreview').hidden=!draft||!$('imposePreviewWrap').hidden;
  $('imposeApply').hidden=!draft;
  $('imposeW').parentElement.parentElement.hidden=$('imposePreset').value!=='custom';
}
function clearPreview(){if(url)URL.revokeObjectURL(url);url=null;$('imposePreviewImage').removeAttribute('src');$('imposePreviewOpen').removeAttribute('href');$('imposePreviewWrap').hidden=true;}
function reset(){status('');draft=null;clearPreview();$('imposeSide').replaceChildren(new Option('Schöndruck','1'),new Option('Widerdruck','2'));$('imposeSide').value='1';$('imposeSideWrap').hidden=true;$('imposeSummary').replaceChildren();$('imposeLayoutWrap').hidden=true;$('imposeFormStats').hidden=true;$('imposeApprove').checked=false;$('imposeApprovalLabel').hidden=true;controls();}
function options(){const v=id=>{const el=$(id);if(!el.checkValidity())throw Error('Ungültiger Wert: '+el.parentElement.textContent);return el.value;};
 const o={page:currentPDF().page,sheet_mm:[v('imposeW'),v('imposeH')],margins_mm:['imposeL','imposeT','imposeR','imposeB'].map(v),bleed_mm:v('imposeBleed'),gap_mm:[v('imposeGapX'),v('imposeGapY')],rotation:$('imposeRotation').value,metadata_policy:$('imposeWorkingCopy').checked?'working_copy':'preserve'};
 const duplex=$('imposeDuplex').value,cut=$('imposeMethod').value==='cut_stack',gang=gangMode(),book=bookletMode(),fold=foldMode(),bind=bindMode(),manual=manualMode();
 if(manual){delete o.page;delete o.rotation;o.mode='manual';Object.assign(o,manualEditor.options());if(o.duplex){o.turn=$('imposeTurn').value;o.back_offset_mm=[v('imposeOffsetX'),v('imposeOffsetY')];}}else if(bind){delete o.page;o.mode='binding';o.binding=$('bindType').value;o.start_page=Number(v('imposeStart'));o.end_page=Number(v('imposeEnd'));o.quantity=Number(v('bindQuantity'));o.padding=$('bindPadding').value;o.turn=$('imposeTurn').value;o.back_offset_mm=[v('imposeOffsetX'),v('imposeOffsetY')];o.content_stock=v('bindContentStock');o.grain_along_spine=$('bindGrain').checked;const list=v('bindSections').trim();if(list){if(!/^\d+(\s*,\s*\d+)*$/.test(list))throw Error('Lagenliste als Zahlen mit Komma angeben.');o.sections=list.split(',').map(Number);}else o.section_pages=Number(v('bindSection'));o.spine=$('bindSpineMode').value==='manual'?{mode:'manual',width_mm:v('bindSpine')}:{mode:'caliper',caliper_mm:v('bindCaliper'),extra_mm:v('bindSpineExtra')};if($('bindCover').checked){const pages=[Number(v('bindCoverFront'))];if(v('bindCoverBack'))pages.push(Number(v('bindCoverBack')));o.cover={pages,stock:v('bindCoverStock'),sheet_mm:[v('bindCoverW'),v('bindCoverH')],margins_mm:['bindCoverL','bindCoverT','bindCoverR','bindCoverB'].map(v),bleed_mm:v('bindCoverBleed'),rotation:$('bindCoverRotation').value,sheet_grain:$('bindCoverGrain').value};if(v('bindCoverLimit'))o.cover.limit=Number(v('bindCoverLimit'));}}else if(fold){delete o.page;o.mode='fold_signature';o.preset=$('foldPreset').value;o.start_page=Number(v('imposeStart'));o.end_page=Number(v('imposeEnd'));o.quantity=Number(v('foldQuantity'));o.padding=$('foldPadding').value;o.turn=$('imposeTurn').value;o.back_offset_mm=[v('imposeOffsetX'),v('imposeOffsetY')];}else if(book){delete o.page;o.mode='booklet';o.start_page=Number(v('imposeStart'));o.end_page=Number(v('imposeEnd'));o.quantity=Number(v('bookQuantity'));o.padding=$('bookPadding').value;o.turn=$('imposeTurn').value;o.back_offset_mm=[v('imposeOffsetX'),v('imposeOffsetY')];o.grain_along_fold=$('bookGrain').checked;o.content_stock=v('bookContentStock');o.creep=$('bookCreepMode').value==='max'?{mode:'max',max_mm:v('bookCreepMax')}:{mode:'caliper',content_mm:v('bookCaliper')};if($('bookCover').checked){o.cover_pages=['bookC1','bookC2','bookC3','bookC4'].map(id=>Number(v(id)));o.cover_stock=v('bookCoverStock');o.cover_sheet_mm=[v('bookCoverW'),v('bookCoverH')];o.cover_margins_mm=['bookCoverL','bookCoverT','bookCoverR','bookCoverB'].map(v);o.cover_bleed_mm=v('bookCoverBleed');o.cover_rotation=$('bookCoverRotation').value;o.cover_sheet_grain=$('bookCoverGrain').value;if($('bookCoverLimit').value)o.cover_limit=Number(v('bookCoverLimit'));if(o.creep.mode==='caliper')o.creep.cover_mm=v('bookCoverCaliper');}}else if(gang){delete o.page;o.mode='gang';o.jobs=readJobs();o.duplex=duplex==='separate';if(o.duplex){o.turn=$('imposeTurn').value;o.back_offset_mm=[v('imposeOffsetX'),v('imposeOffsetY')];}}else if(cut){delete o.page;o.mode='cut_stack';o.start_page=Number(v('imposeStart'));o.end_page=Number(v('imposeEnd'));o.record_sides=duplex==='single'?1:2;o.stack_height=Number(v('imposeStackHeight'));o.slot_order=$('imposeSlotOrder').value;o.sheet_order=$('imposeSheetOrder').value;if(duplex!=='single'){o.turn=$('imposeTurn').value;o.back_offset_mm=[v('imposeOffsetX'),v('imposeOffsetY')];}}
 else if(duplex!=='single'){o.back_page=Number(v('imposeBackPage'));o.turn=$('imposeTurn').value;o.duplex_layout=duplex;if(duplex==='separate')o.back_offset_mm=[v('imposeOffsetX'),v('imposeOffsetY')];}
 o.sheet_grain=$('imposeSheetGrain').value;if(!gang&&!book&&!fold&&!bind&&!manual)o.product_grain=$('imposeProductGrain').value;
 o.marks={crop:$('imposeCrop').checked,registration:$('imposeReg').checked};if(o.marks.crop){o.marks.length_mm=v('imposeMarkLength');o.marks.offset_mm=v('imposeMarkOffset');o.marks.crop_color=$('imposeMarkColor').value;}
 const info=machine.metadata();if(info)o.machine=info;
 const extras=press.options();if(extras)o.press=extras;
 if(gang||manual)return o;if($('imposeMode').value==='grid')o.grid=[Number(v('imposeCols')),Number(v('imposeRows'))];else if($('imposeLimit').value)o.limit=Number(v('imposeLimit'));return o;}
function draw(plan){const side=plan.sides[Number($('imposeSide').value)-1]||plan.sides[0];const c=$('imposeLayout'),ctx=c.getContext('2d'),[w,h]=(side.sheet_mm||plan.options.sheet_mm).map(Number),[l,t,r,b]=(side.margins_mm||plan.options.margins_mm).map(Number);
 const scale=Math.min((c.width-28)/w,(c.height-28)/h),ox=(c.width-w*scale)/2,oy=(c.height-h*scale)/2;
 const xy=(x,y)=>[ox+x*scale,oy+(h-y)*scale];
 function box(coords,fill,stroke){const [x0,y0,x1,y1]=coords.map(Number),[x,y]=xy(x0,y1),bw=(x1-x0)*scale,bh=(y1-y0)*scale;if(fill){ctx.fillStyle=fill;ctx.fillRect(x,y,bw,bh);}if(stroke){ctx.strokeStyle=stroke;ctx.strokeRect(x,y,bw,bh);}}
 ctx.fillStyle='#242830';ctx.fillRect(0,0,c.width,c.height);ctx.lineWidth=1;box([0,0,w,h],'#f4f4f3','#a0a5af');ctx.setLineDash([5,4]);box([l,b,w-r,h-t],null,'#9b9ba0');ctx.setLineDash([]);
 for(const p of (side.slots||side.placements)){const empty=(plan.kind==='cut_stack'&&p.record==null)||(['booklet','fold_signature','binding','manual'].includes(plan.kind)&&p.page==null);box(p.bleed_mm,empty?'#dedfe1':plan.kind==='gang'?palette[(p.job-1)%palette.length]:side.side==='shared'&&p.page!==side.page?'#e7c7cc':p.rotation%180===90?'#d9c6ed':'#b8d7e8','#78889a');box(p.trim_mm,null,'#34485d');const [x0,y0,x1,y1]=p.trim_mm.map(Number);if(Math.min(x1-x0,y1-y0)*scale>22){const [x,y]=xy((x0+x1)/2,(y0+y1)/2);ctx.fillStyle='#243446';ctx.font='12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(['booklet','fold_signature','binding','manual'].includes(plan.kind)?(empty?'–':String(p.page)):plan.kind==='gang'?'A'+p.job:plan.kind==='cut_stack'?(empty?'–':String(p.record)):side.side==='shared'?(p.page===side.page?'V':'R')+p.pair_number:String(p.number),x,y);if(['fold_signature','binding','manual'].includes(plan.kind)&&!empty){ctx.save();ctx.translate(x,y);ctx.rotate(p.rotation*Math.PI/180);ctx.beginPath();ctx.moveTo(-3,-8);ctx.lineTo(0,-12);ctx.lineTo(3,-8);ctx.strokeStyle='#243446';ctx.stroke();ctx.restore();}}}
 if(plan.kind==='booklet'){ctx.strokeStyle='#81531a';ctx.setLineDash([4,3]);for(const sp of side.spreads){const [l,b,r,t]=sp.trim_mm.map(Number);const line=sp.rotation%180===0?[(l+r)/2,b,(l+r)/2,t]:[l,(b+t)/2,r,(b+t)/2];ctx.beginPath();ctx.moveTo(...xy(line[0],line[1]));ctx.lineTo(...xy(line[2],line[3]));ctx.stroke();}ctx.setLineDash([]);}
 if(['fold_signature','binding'].includes(plan.kind)){ctx.strokeStyle='#81531a';ctx.setLineDash([4,3]);for(const line of side.fold_lines){ctx.beginPath();ctx.moveTo(...xy(...line.slice(0,2).map(Number)));ctx.lineTo(...xy(...line.slice(2).map(Number)));ctx.stroke();}ctx.setLineDash([]);}
 if(plan.kind==='manual'){ctx.setLineDash([4,3]);for(const g of side.guides){ctx.strokeStyle=g.kind==='fold'?'#81531a':'#555';const line=g.line_mm.map(Number);ctx.beginPath();ctx.moveTo(...xy(line[0],line[1]));ctx.lineTo(...xy(line[2],line[3]));ctx.stroke();}ctx.setLineDash([]);}
 drawPress(ctx,side,xy,scale);
 for(const m of side.marks.segments){const [x0,y0,x1,y1]=m.line_mm.map(Number);ctx.strokeStyle=m.kind==='registration'?'#272727':'#555';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(...xy(x0,y0));ctx.lineTo(...xy(x1,y1));ctx.stroke();}
 const stats=$('imposeFormStats');stats.replaceChildren();stats.hidden=!['gang','booklet','fold_signature','binding'].includes(plan.kind);if(plan.kind==='binding'){const f=plan.forms.find(f=>f.component===side.component&&f.section===side.section);const title=document.createElement('p');title.textContent=(side.component==='cover'?'Umschlag':'Lage '+side.section+' · '+f.pages_per_section+' Seiten')+' · '+f.copies_per_sheet+' Nutzen · '+f.print_count+' Bogen · Überlauf '+f.overrun;stats.append(title);const detail=document.createElement('p');detail.textContent=(side.component==='cover'?'Rücken: '+number(plan.spine_mm)+' mm · Sollformat '+plan.cover_trim_mm.map(number).join(' × ')+' mm':'Sammelfolge '+f.logical_start+'–'+f.logical_end+(f.fold_steps.length?' · '+f.fold_steps.map((st,i)=>(i+1)+'. '+st.axis.toUpperCase()+st.crease+' '+(st.moving==='low'?'links/unten':'rechts/oben')+' '+(st.over?'darüber':'darunter')).join(' | '):' · Einzelblatt'));stats.append(detail);}else if(plan.kind==='fold_signature'){const title=document.createElement('p');title.textContent='Falzbogen '+side.signature+' · '+side.copies_per_sheet+' Nutzen · '+side.print_count+' Druckbogen je Form';stats.append(title);const detail=document.createElement('p');detail.textContent=plan.fold_steps.map((f,i)=>(i+1)+'. '+(f.axis==='x'?'Vertikaler':'Horizontaler')+' Falz an Rasterachse '+f.crease+' · '+(f.moving==='low'?'links/unten':'rechts/oben')+' '+(f.over?'darüber':'darunter')).join(' | ');stats.append(detail);}else if(plan.kind==='booklet'){const c=plan.components.find(c=>c.component===side.component);const title=document.createElement('p');title.textContent=(side.component==='cover'?'Umschlag':'Inhalt')+' · Bogen '+side.sheet_index+' · '+side.copies_per_sheet+' offene Nutzen · '+side.print_count+' Bogen pro Form · Bundzuwachs '+number(side.creep_mm)+' mm';stats.append(title);const detail=document.createElement('p');detail.textContent='Quellseiten '+side.source_pair.map(v=>v??'leer').join(' / ')+' · Überlauf '+c.overrun_booklets+' Exemplare';stats.append(detail);}else if(plan.kind==='gang'){const form=plan.forms[side.form-1];const title=document.createElement('p');title.textContent='Form '+form.number+' · '+form.print_count+' Bogen drucken · '+number(form.trim_utilization_percent)+' % Endformatfläche';stats.append(title);form.copies_per_job.forEach((n,i)=>{if(!n)return;const p=document.createElement('p');p.textContent='A'+(i+1)+' · '+plan.options.jobs[i].name+': '+n+' × '+form.print_count+' = '+form.produced_per_job[i]+' Exemplare';stats.append(p);});}
 $('imposeLayoutNote').textContent=['booklet','fold_signature','binding','manual'].includes(plan.kind)?'Nummern = Quellseiten · – = ergänzte Leerseite · gestrichelt = Falz.':plan.kind==='gang'?'A1, A2 … = Aufträge. Auflagen je Form in der Liste oben; PDF-Seite nicht nur einmal drucken.':plan.kind==='cut_stack'?'Nummern = Datensätze im gewählten Bereich · Grau/– = leerer Restnutzen.':'Pastellflächen: Beschnitt · dunkle Linien: Endformat.'; $('imposeLayoutWrap').hidden=false;}
async function post(stage,request,file){const data=new TextEncoder().encode(JSON.stringify(request)),header=new DataView(new ArrayBuffer(4));header.setUint32(0,data.byteLength);const r=await fetch('/api/impose-'+stage,{method:'POST',headers:{'Content-Type':'application/x-printpilot-impose'},body:new Blob([header,data,file])});if(!r.ok){const e=await r.json();throw Error(e.error||'Ausschießen fehlgeschlagen.');}return r;}
function same(d){const c=currentPDF();return c.file===d.file&&c.report?.source_sha256===d.source&&(['cut_stack','gang','booklet','fold_signature','binding','manual'].includes(d.request.options.mode)||c.page===d.request.options.page);}
for(const id of ids)$(id).addEventListener('change',()=>{if(id==='imposePreset'&&$('imposePreset').value!=='custom'){const [w,h]=$('imposePreset').value.split(',');$('imposeW').value=w;$('imposeH').value=h;}if(id==='imposeW'||id==='imposeH')$('imposePreset').value='custom';if(id==='imposeDuplex'||id==='imposeMethod')renderJobs();if(id==='bookCover'&&!$('bookCover').checked){$('imposeStart').value='1';$('imposeEnd').value=String(currentPDF().report?.page_count||1);$('bookPadding').value='before_last';}if(id==='bookCover'&&$('bookCover').checked&&currentPDF().report?.page_count>=5){const n=currentPDF().report.page_count;$('bookC1').value='1';$('bookC2').value='2';$('bookC3').value=String(n-1);$('bookC4').value=String(n);$('imposeStart').value='3';$('imposeEnd').value=String(n-2);$('bookPadding').value='end';}reset();});
$('imposeApprove').addEventListener('change',controls);$('imposeSide').addEventListener('change',()=>{clearPreview();if(draft){draw(draft.plan);$('imposeApprove').checked=false;showSheet();}});$('imposeDetails').addEventListener('toggle',controls);
document.addEventListener('pdf-report-changed',()=>{const {file,report,page}=currentPDF();const changed=!identity||identity.file!==file||identity.sha!==report?.source_sha256;if(changed){if(identity?.file&&identity.file!==file)press.clearJob();$('bookCover').checked=false;$('bindCover').checked=false;gangJobs=[];renderJobs();$('imposeStart').value='1';$('imposeEnd').value=String(report?.page_count||1);reset();}else if(identity.page!==page&&$('imposeMethod').value==='step_repeat')reset();identity={file,sha:report?.source_sha256,page};controls();});
let helpKey='';
function sheetAdvice(){
 const {report}=currentPDF();
 const panel=$('sheetHelp');
 panel.hidden=true;
 if(!report){helpKey='';return;}
 if(draft)return;
 let info,config;
 try{config=options();info=sheetSources(report,config);}catch{return;}
 const {missing,short}=info;
 if(!missing.length&&!short.length)return;
 panel.hidden=false;
 const key=report.source_sha256+':'+JSON.stringify(missing[0]?.trim_plan?.target_display_mm)+':'+missing.map(p=>p.page).join(',');
 const dims=missing.map(p=>p.boxes.CropBox.size_mm);
 const formats=[...new Set(dims.map(size=>size.map(number).join(' × ')+' mm'))];
 if(helpKey!==key){
   helpKey=key;
   $('sheetChoice').value='crop';
   const target=missing[0]?.trim_plan?.target_display_mm;
   if(dims.length){
     [$('sheetW').value,$('sheetH').value]=(target||dims[0]).map(v=>Number(v).toFixed(5));
     if(target)$('sheetChoice').value='custom';
   }
 }
 const custom=$('sheetChoice').value==='custom';
 $('sheetTrim').hidden=!missing.length;
 $('sheetSize').hidden=!custom;
 $('sheetTitle').textContent=missing.length?'Endformat bestätigen':'Beschnitt prüfen';
 $('sheetReason').textContent=missing.length?
   (missing.length===1?'Seite '+missing[0].page+' hat':missing.length+' Seiten haben')+' keine TrimBox. Sichtbereich '+formats.slice(0,3).join(' / ')+(formats.length>3?' …':'')+'.':
   'Der angeforderte Beschnitt ist nicht vollständig ausgewiesen.';
 const scope=config.cover||config.cover_pages?'Alle Nutzen einschließlich Umschlag':config.jobs?'Alle Aufträge dieser Sammelform':'Alle Nutzen';
 $('sheetBleed').textContent=short.length?scope+' mit 0 mm Beschnitt. Für randabfallende Motive zuerst Beschnitt ergänzen.':'';
 $('sheetContinue').textContent=short.length?'Vorschau ohne Beschnitt':'Format übernehmen und anzeigen';
 $('sheetKeep').hidden=!short.length||!missing.length||!custom||
   short.some(n=>report.pages[n-1].boxes.BleedBox.source!=='defined');
 for(const id of ['sheetChoice','sheetW','sheetH','sheetContinue','sheetKeep'])$(id).disabled=busy;
}
async function sendEdit(stage,params,file){
 const response=await fetch('/api/'+stage+'?'+params,{method:'POST',headers:{'Content-Type':'application/pdf'},body:file});
 if(!response.ok)throw Error((await response.json()).error||'Endformat konnte nicht gesetzt werden.');
 return response;
}
function explain(error){
 const msg=error.message;
 if(/bleed|BleedBox/i.test(msg))return 'Beschnitt fehlt oder reicht nicht aus. Bitte die Beschnittzugabe prüfen oder ohne Beschnitt rechnen.';
 if(/requested grid does not fit/i.test(msg))return 'Das Raster passt nicht auf den Druckbogen.';
 if(/no complete use fits/i.test(msg))return 'Der Nutzen ist größer als die verfügbare Druckfläche.';
 if(/trimbox sizes|matching displayed|matching trim/i.test(msg))return 'Die Endformate passen nicht zusammen. Bitte die Maße der verwendeten Seiten vergleichen.';
 if(/unsupported (page|document) feature/i.test(msg))return 'Diese PDF enthält nicht unterstützte Elemente. Bitte eine Druck-PDF ohne interaktive Elemente exportieren. '+msg.split(':').pop();
 if(/explicit valid TrimBox/i.test(msg))return 'Die Seitenrahmen sind widersprüchlich. Bitte Endformat und Sichtbereich prüfen.';
 return msg;
}
for(const id of ['sheetChoice','sheetW','sheetH'])$(id).addEventListener('input',reset);
$('sheetContinue').onclick=()=>calculate('accept');
$('sheetKeep').onclick=()=>calculate('keep');
$('imposePlan').addEventListener('click',()=>calculate());
async function calculate(choice){
 if(busy)return;
 reset();
 const {file,report}=currentPDF();
 if(!file||!report)return;
 let o,missing,short,size;
 try{
   o=options();
   ({missing,short}=sheetSources(report,o));
   if((missing.length||short.length)&&!choice){
     $('sheetHelp').scrollIntoView({block:'center'});
     $('sheetContinue').focus({preventScroll:true});
     status('Bitte den Vorschlag zum Endformat und Beschnitt bestätigen.');
     return;
   }
   if(choice==='keep'&&$('sheetKeep').hidden)return;
   if(missing.length&&document.documentElement.dataset.trim==='no')throw Error('Bitte PDF-Dienst 7.7 starten und neu verbinden.');
   if(missing.length&&$('sheetChoice').value==='custom'){
     size=[$('sheetW').value,$('sheetH').value];
     if(!size.every(v=>Number(v)>=0.01)||missing.some(p=>size.some((v,i)=>Number(v)>Number(p.boxes.CropBox.size_mm[i])+.00003)))throw Error('Das Endformat muss auf jede betroffene Seite passen.');
   }
 }catch(e){status(e.message,true);$('imposeStatus').scrollIntoView({block:'center'});return;}
 const zero=short.length&&choice==='accept';
 if(zero)o=withoutBleed(o);
 busy=true;controls();
 status(missing.length?'Endformat wird für den Bogen übernommen …':'Bogen wird berechnet …');
 try{
   const copy=await sheetCopy(file,report,missing,size,sendEdit);
   if(currentPDF().report!==report)return;
   const request={source:copy.source,options:o};
   const response=await post('plan',request,copy.file),data=await response.json();
   const d={file,source:report.source_sha256,working:copy.file,request,zero,...data};
if(!same(d))return;draft=d;const p=d.plan,rot=p.placements.filter(i=>i.rotation%180===90).length;const summary=$('imposeSummary');const line=document.createElement('p');line.textContent=p.kind==='manual'?p.count+' individuelle Nutzen · '+p.sheet_count+' Druckbogen · '+number(p.trim_utilization_percent)+' % Endformatfläche':p.kind==='binding'?p.logical_page_count+' Seiten · '+p.section_count+' Lagen ('+p.section_sizes.join(' + ')+') · Rücken '+number(p.spine_mm)+' mm'+(p.spine_estimated?' (geschätzt)':'')+' · '+p.blank_pages_added+' Leerseiten · '+p.sheet_count+' Druckbogen':p.kind==='fold_signature'?p.signature_count+' Falzbogen à '+p.pages_per_signature+' Seiten · '+p.blank_pages_added+' Leerseiten · '+p.sheet_count+' Druckbogen':p.kind==='booklet'?p.logical_page_count+' Seiten · '+p.nested_sheet_count+' gefalzte Bogen · '+p.blank_pages_added+' Leerseiten · '+p.sheet_count+' Druckbogen (Auflage)':p.kind==='gang'?p.total_quantity+' Exemplare · '+p.form_count+' Druckformen · '+p.sheet_count+' Bogen · '+number(p.trim_utilization_percent)+' % Ø Endformatfläche':p.kind==='cut_stack'?p.record_count+' Datensätze · '+p.count+' Nutzen/Bogen · '+p.sheet_count+' Bogen · '+p.batches.length+' Schneidestapel · '+p.blank_slots+' leere Nutzen':p.count+' Nutzen · '+number(p.trim_utilization_percent)+' % Endformatfläche · '+rot+' gedreht';summary.append(line);
 if(missing.length||zero){
   const applied=document.createElement('p');
   applied.textContent=(missing.length?'Endformat für diesen Bogen übernommen · '+(size?size.map(number).join(' × ')+' mm':'jeweiliger Sichtbereich')+'. ':'')+(zero?'Alle Nutzen ohne Beschnitt (0 mm).':'');
   applied.className='pf-warning';
   summary.append(applied);
 }
 const note=document.createElement('p');note.className='small muted';note.textContent=p.kind==='manual'?'Geometrie, Abstände und Wendung geprüft. Vorschau-Linien werden nicht gedruckt.':p.kind==='binding'?'Sammelfolge und linke Bundpaarung geprüft. Falz-, Fräs- und Beschnittzugaben am Muster prüfen.':p.kind==='fold_signature'?'Falzmodell und Seitenzuordnung rechnerisch geprüft; physisches Muster erforderlich. Keine Zwischenbeschnitt- oder Wickelbreitenkorrektur.':p.kind==='booklet'?'Lesereihenfolge und Wendezuordnung geprüft. Umschlag/Inhalt im Laufzettel getrennt.':p.kind==='gang'?'Auflagen exakt geprüft. Einzelproduktion: '+p.baseline_sheet_count+' Bogen · Einsparung: '+p.sheet_saving+' Bogen (gleiche Packstrategie). Jede Form gemäß Laufzettel drucken.':p.kind==='cut_stack'?'Schnitt- und Stapelfolge rechnerisch geprüft. Stapel 1 bis '+p.batches.length+' nacheinander schneiden, Teilstapel in der festgelegten Reihenfolge sammeln. CSV-Zuordnung liegt im ZIP bei.':p.algorithm.startsWith('mixed')?'Gemischte Reihen / Spalten.':'Einheitliches Raster.';if(p.metadata_changes.remove_xmp||p.metadata_changes.remove_info_keys.length)note.textContent+=' PDF/X-Metadaten werden entfernt.';summary.append(note);
 const detail=document.createElement('p');detail.className='small muted';const m=p.sides[0].marks;detail.textContent=(['booklet','fold_signature','binding'].includes(p.kind)?p.output_page_count+' Bogen-PDF-Seiten':p.kind==='gang'?p.output_page_count+' Form-PDF-Seiten':p.kind==='cut_stack'?p.output_page_count+' Ausgabe-PDF-Seiten':p.sides[0].side==='shared'?'Gemeinsame Form (2 Druckgänge)':p.sides.length===2?'Zwei Bogen-PDF-Seiten':'Einseitig')+' · '+m.crop_segments+' Schneidemarken · '+m.registration_targets+' Passerziele'+(m.omitted_segments?' · '+m.omitted_segments+' kollidierende Marken ausgelassen':'');summary.append(detail);
 $('imposeSide').replaceChildren();p.sides.forEach((s,i)=>{$('imposeSide').append(new Option(p.kind==='binding'?(s.component==='cover'?'Umschlag':'Lage '+s.section)+' · '+(s.side==='back'?'Widerdruck':'Schöndruck'):p.kind==='fold_signature'?'Falzbogen '+s.signature+' · '+(s.side==='back'?'Widerdruck':'Schöndruck'):p.kind==='booklet'?(s.component==='cover'?'Umschlag':'Inhalt')+' · Falzbogen '+s.sheet_index+' · '+(s.side==='back'?'Widerdruck':'Schöndruck'):p.kind==='gang'?'Form '+s.form+' · '+s.print_count+' Bogen · '+(s.side==='back'?'Widerdruck':'Schöndruck'):p.kind==='cut_stack'?'Stapel '+s.batch+' · Bogen '+s.sheet+' · '+(s.side==='back'?'Rückseite':'Vorderseite')+' (PDF '+(i+1)+')':s.side==='back'?'Widerdruck':s.side==='shared'?'Gemeinsame Form':'Schöndruck',String(i+1)));});$('imposeSideWrap').hidden=p.sides.length<=1;draw(p);$('imposeApprovalLabel').hidden=false;status('Bogenplan erstellt. PDF-Vorschau vor Freigabe prüfen.');
 $('imposeSummary').scrollIntoView({block:'start'});
 }catch(e){status(explain(e),true);$('imposeStatus').scrollIntoView({block:'center'});}
 finally{busy=false;controls();}
 if(draft&&document.body.dataset.tool==='impose')await showSheet();
}
$('backSource').onclick=()=>{$('imposePreviewWrap').hidden=true;controls();};
$('imposePreview').addEventListener('click',showSheet);
async function showSheet(){const d=draft;if(!d||!same(d))return;clearPreview();busy=true;controls();status('Druckbogen wird temporär gerendert …');try{const r=await post('preview',{...d.request,token:d.token,preview_side:Number($('imposeSide').value)},d.working),blob=await r.blob();if(draft!==d||!same(d))return;url=URL.createObjectURL(blob);$('imposePreviewImage').src=url;$('imposePreviewOpen').href=url;$('sheetCaption').textContent=$('imposeSide').selectedOptions[0].textContent+(d.zero?' · 0 mm Beschnitt':'')+' · '+(d.plan.output_page_count??d.plan.sides.length)+((d.plan.output_page_count??d.plan.sides.length)===1?' Seite':' Seiten');
 await $('imposePreviewImage').decode();
 if(draft!==d||!same(d))return;
 $('imposePreviewWrap').hidden=false;
 status('Vorschau prüfen und unter dem Bogen speichern.');
 }catch(e){status(e.message,true);}finally{busy=false;controls();}}

$('saveSheet').onclick=()=>exportSheet(true);
$('imposeApply').onclick=()=>exportSheet(false);
async function exportSheet(fromPreview){
 const d=draft;
 if(busy||!d||!same(d))return;
 if(fromPreview?($('imposePreviewWrap').hidden||!url):!$('imposeApprove').checked)return;
 busy=true;controls();status('PDF-Druckbogen wird erzeugt und nachgeprüft …');try{const r=await post('apply',{...d.request,token:d.token,approve:true},d.working),blob=await r.blob();if(draft!==d||!same(d))return;const link=document.createElement('a'),u=URL.createObjectURL(blob);link.href=u;link.download=d.file.name.replace(/\.pdf$/i,'')+(d.plan.kind==='manual'?'-individuell.zip':d.plan.kind==='binding'?'-buchbindung.zip':d.plan.kind==='fold_signature'?'-falzmodell.zip':d.plan.kind==='booklet'?'-broschuere.zip':d.plan.kind==='gang'?'-sammelformen.zip':d.plan.kind==='cut_stack'?'-cut-stack.zip':'-druckbogen.zip');document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);reset();status('Druckbogen als ZIP erstellt. Nachprüfung rechts.');await reviewCopy(d.file,blob,'Druckbogen',{sheet:true});}catch(e){status(e.message,true);}finally{busy=false;controls();}}
$('gangAddJob').addEventListener('click',()=>{if(gangJobs.length>=24)return;const used=new Set(gangJobs.flatMap(j=>[j.page,j.back_page]));let p=1;while(used.has(p))p++;gangJobs.push(defaultJob(gangJobs.length+1,p));renderJobs();reset();});
$('gangImportFiles').addEventListener('change',importControls);$('gangImportApprove').addEventListener('change',importControls);
$('gangImport').addEventListener('click',async()=>{const files=Array.from($('gangImportFiles').files),previous=currentPDF().file;if(files.length<2||files.length>24||!$('gangImportApprove').checked)return;
 const total=files.reduce((s,f)=>s+f.size,0);if(total>100*1024*1024||files.some(f=>!f.size)){$('gangImportStatus').textContent='PDF-Paket darf maximal 100 MiB groß sein.';return;}
 busy=true;reset();$('gangImportStatus').textContent='PDFs werden geprüft und zusammengestellt …';
 try{const params=new URLSearchParams({sizes:JSON.stringify(files.map(f=>f.size)),approve:'1'});const r=await fetch('/api/gang-import?'+params,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:new Blob(files)});if(!r.ok){const e=await r.json();throw Error(e.error||'Import fehlgeschlagen.');}
 const counts=JSON.parse(r.headers.get('X-PrintPilot-Page-Counts')),blob=await r.blob();if(!Array.isArray(counts)||counts.length!==files.length||counts.some(n=>!Number.isInteger(n)||n<1))throw Error('Ungültige Quellenzuordnung.');
 if(currentPDF().file!==previous)return;const combined=new File([blob],bindMode()?'Buch-Quellen.pdf':'Sammelform-Quellen.pdf',{type:'application/pdf'});await selectFile(combined);if(currentPDF().file!==combined||!currentPDF().report)throw Error('Zusammengestellte PDF konnte nicht geöffnet werden.');
 let first=1;gangJobs=files.map((f,i)=>{let name=f.name.replace(/\.pdf$/i,'').slice(0,65)+' ('+(i+1)+')';const j=defaultJob(i+1,first,name,counts[i]===2?first+1:first);first+=counts[i];return j;});if(bookletMode()&&files.length===2&&counts[0]===4){$('bookCover').checked=true;['bookC1','bookC2','bookC3','bookC4'].forEach((id,i)=>$(id).value=String(i+1));$('imposeStart').value='5';$('imposeEnd').value=String(counts[0]+counts[1]);$('bookPadding').value='end';}if(bindMode()&&files.length===2&&[1,2].includes(counts[0])){$('bindCover').checked=true;$('bindCoverFront').value='1';$('bindCoverBack').value=counts[0]===2?'2':'';$('imposeStart').value=String(counts[0]+1);$('imposeEnd').value=String(counts[0]+counts[1]);}
 renderJobs();reset();$('gangImportStatus').textContent=files.length+' Quellen importiert. Seitenbereich und ggf. Umschlagseiten prüfen; bei Sammelformen die Auflagen kontrollieren.';
 }catch(e){$('gangImportStatus').textContent=e.message;}finally{busy=false;renderJobs();controls();}});
controls();
