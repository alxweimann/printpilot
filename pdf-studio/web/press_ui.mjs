const $=id=>document.getElementById(id);
const names={label:'Bogenbeschriftung',offset:'Offset · 20 CMYK-Felder',digital:'Digital · 8 CMYK-Felder',registration:'Passerkreuz',crop:'Schnittmarke',fold:'Falzmarke',gripper:'Greiferpfeil',lay:'Anlagedreieck'};
const scopes={all:'Alle Bogen',content:'Inhalt',cover:'Umschlag'};
export function validateSet(data){
 if(data?.kind!=='printpilot-press'||data.version!==1||!Array.isArray(data.items)||!data.items.length||data.items.length>40)throw Error('Ungültiger Markensatz.');
 return data.items.map(m=>{
  if(!m||!Object.hasOwn(names,m.kind)||!Object.hasOwn(scopes,m.scope)||![0,90,180,270].includes(m.rotation)||!Array.isArray(m.xy_mm)||m.xy_mm.length!==2||!m.xy_mm.every(n=>Number.isFinite(n)&&n>=0&&n<=2000)||!Number.isFinite(m.size_mm)||m.size_mm<1||m.size_mm>(m.kind==='label'?10:30))throw Error('Ungültige Markengeometrie.');
  return {kind:m.kind,scope:m.scope,xy_mm:m.xy_mm,size_mm:m.size_mm,rotation:m.rotation};
 });
}
export function pressEditor(reset){
 let items=[],busy=false;
 const list=$('pressList'),msg=$('pressStatus');
 for(const [k,v] of Object.entries(names))$('pressKind').append(new Option(v,k));
 function controls(lock){
  busy=lock;
  for(const el of $('pressFields').querySelectorAll('input,button,select'))el.disabled=busy;
  $('pressSave').disabled=busy||!items.length;$('pressAdd').disabled=busy||items.length>=40;
  $('pressList').hidden=!$('pressEnabled').checked;
 }
 function render(){
  list.replaceChildren();
  items.forEach((m,i)=>{
   const row=document.createElement('div');row.className='gang-row';
   const head=document.createElement('div');head.className='gang-title';
   const label=document.createElement('strong');label.textContent=(i+1)+' · '+names[m.kind];
   const remove=document.createElement('button');remove.type='button';remove.textContent='Entfernen';remove.onclick=()=>{items.splice(i,1);if(!items.length)$('pressEnabled').checked=false;render();reset();};
   head.append(label,remove);row.append(head);
   const fields=document.createElement('div');fields.className='bleed-fields';
   function field(name,value,update,choices,min=0,max=2000){
    const l=document.createElement('label');l.textContent=name;
    const input=document.createElement(choices?'select':'input');
    if(choices){for(const [v,t] of Object.entries(choices))input.append(new Option(t,v));}
    else Object.assign(input,{type:'number',min,max,step:.01,required:true});
    input.value=String(value);input.oninput=()=>{update(input.value);reset();};l.append(input);return l;
   }
   fields.append(field('X',m.xy_mm[0],v=>m.xy_mm[0]=Number(v)),field('Y',m.xy_mm[1],v=>m.xy_mm[1]=Number(v)),field(m.kind==='label'?'Schrift':m.kind==='offset'||m.kind==='digital'?'Feld':'Größe',m.size_mm,v=>m.size_mm=Number(v),null,1,m.kind==='label'?10:30));
   const rotations={0:'0°',90:'90°',180:'180°',270:'270°'};
   if(m.kind!=='registration')fields.append(field('Winkel',m.rotation,v=>m.rotation=Number(v),rotations));
   row.append(fields,field('Komponente',m.scope,v=>m.scope=v,scopes));list.append(row);
  });controls(busy);
 }
 function template(){
  if([...list.querySelectorAll('input')].some(el=>!el.checkValidity()))throw Error('Position und Größe der Marken prüfen.');
  return {kind:'printpilot-press',version:1,items:validateSet({kind:'printpilot-press',version:1,items})};
 }
 $('pressAdd').onclick=()=>{
  const kind=$('pressKind').value;
  items.push({kind,xy_mm:[Number($('imposeL').value)+1,Number($('imposeB').value)+1+items.length*6],size_mm:kind==='label'?2.5:4,rotation:0,scope:'all'});
  $('pressEnabled').checked=true;render();reset();
 };
 $('pressSave').onclick=()=>{
  try{
   const url=URL.createObjectURL(new Blob([JSON.stringify(template(),null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='PrintPilot-Markensatz.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){msg.textContent=e.message;}
 };
 $('pressLoad').onchange=async()=>{
  const file=$('pressLoad').files[0];if(!file)return;
  try{
   if(file.size>50000)throw Error('Markensatz zu groß.');
   const imported=validateSet(JSON.parse(await file.text()));if(busy)return;
   items=imported;$('pressEnabled').checked=true;render();reset();msg.textContent='Markensatz geladen. Auftragsdaten und Positionen prüfen.';
  }catch(e){msg.textContent=e.message;}finally{$('pressLoad').value='';}
 };
 for(const id of ['pressEnabled','pressJob','pressCustomer','pressQuantity','pressStock','pressGsm','pressCoverGsm'])$(id).oninput=()=>{controls(busy);reset();};
 function options(){
  if(!$('pressEnabled').checked)return null;
  const number=id=>{if(!$(id).checkValidity())throw Error('Auflage und Grammatur prüfen.');return $(id).value?Number($(id).value):null;};
  return {items:template().items,job:$('pressJob').value,customer:$('pressCustomer').value,stock:$('pressStock').value,quantity:number('pressQuantity'),gsm:number('pressGsm'),cover_gsm:number('pressCoverGsm')};
 }
 function clearJob(){
  for(const id of ['pressJob','pressCustomer','pressQuantity','pressStock','pressGsm','pressCoverGsm'])$(id).value='';
  if(items.length)msg.textContent='Neue Datei. Auftragsdaten zurückgesetzt. Markensatz prüfen.';
 }
 function getSet(){return $('pressEnabled').checked?template():null;}
 function setSet(data){
  items=data?structuredClone(validateSet(data)):[];
  $('pressEnabled').checked=!!data;render();
  msg.textContent=data?'Markensatz aus Maschinenprofil übernommen.':'Keine Zusatzmarken im Maschinenprofil.';
 }
 return {controls,options,clearJob,getSet,setSet};
}
export function drawPress(ctx,side,xy,scale){
 for(const item of side.press_items||[]){
  const [x,y,r,t]=item.box_mm.map(Number),[u,v]=xy((x+r)/2,(y+t)/2),s=Number(item.size_mm)*scale;
  ctx.save();ctx.translate(u,v);ctx.rotate(item.rotation*Math.PI/180);ctx.fillStyle='#111';
  if(item.patches){
   item.patches.forEach((p,i)=>{
    const [c,m,y,k]=[...p].map(n=>n==='1'?1:Number(n)/10);
    ctx.fillStyle='rgb('+[c,m,y].map(a=>Math.round(255*(1-a)*(1-k))).join(',')+')';
    ctx.fillRect((i-item.patches.length/2)*s,-s/2,s,s);
   });
  }else if(item.kind==='label'){
   ctx.font=s+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.fillText(item.text,0,0,(item.rotation%180?t-y:r-x)*scale);
  }else{
   ctx.beginPath();ctx.moveTo(-s/2,-s/2);ctx.lineTo(item.kind==='lay'?-s/2:s/2,item.kind==='lay'?s/2:-s/2);
   ctx.lineTo(item.kind==='lay'?s/2:0,s/2);ctx.closePath();ctx.fill();
  }
  ctx.restore();
 }
}
