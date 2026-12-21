import {validateSet} from './press_ui.mjs';
const $=id=>document.getElementById(id);
const storageKey='printpilot.pdfstudio.machines.v1';
const ranges={W:[10,2000],H:[10,2000],L:[0,1000],T:[0,1000],R:[0,1000],B:[0,1000],OffsetX:[-20,20],OffsetY:[-20,20],Bleed:[0,30],GapX:[0,1000],GapY:[0,1000],MarkLength:[1,15],MarkOffset:[.2,10]};
const choices={Turn:['left_right','top_bottom'],SheetGrain:['unknown','width','height'],MarkColor:['black','registration']};
const flags=['Crop','Reg'];
const keys=[...Object.keys(ranges),...Object.keys(choices),...flags];
export const examples=['Xerox Iridesse 1','Xerox Iridesse 2','Xerox Versant','Offset'].map((name,i)=>({
 name,checked:false,marks:null,settings:{W:i===3?700:450,H:i===3?500:320,L:5,T:5,R:5,B:10,OffsetX:0,OffsetY:0,Bleed:3,GapX:0,GapY:0,MarkLength:3,MarkOffset:.5,Turn:'left_right',SheetGrain:'unknown',MarkColor:'black',Crop:false,Reg:false}
}));
export function profile(raw){
 if(!raw||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>80||/[\x00-\x1f\x7f]/.test(raw.name)||typeof raw.checked!=='boolean'||!raw.settings)throw Error('Profilname oder Einstellungen ungültig.');
 const settings={};
 for(const k of keys){
  const v=raw.settings[k];
  if(k in ranges){
   const [lo,hi]=ranges[k];
   if(!Number.isFinite(v)||v<lo||v>hi||Math.abs(v*100-Math.round(v*100))>1e-7)throw Error('Wert für '+k+' ist ungültig.');
  }else if(k in choices?!choices[k].includes(v):typeof v!=='boolean')throw Error('Einstellung für '+k+' ist ungültig.');
  settings[k]=v;
 }
 const {W,H,L,T,R,B}=settings;
 if(L+R>=W||T+B>=H)throw Error('Die Ränder lassen keine Druckfläche übrig.');
 const marks=raw.marks===null?null:{kind:'printpilot-press',version:1,items:validateSet(raw.marks)};
 return {name:raw.name.trim(),checked:raw.checked,settings,marks};
}
export function readLibrary(data){
 if(data?.kind!=='printpilot-machines'||data.version!==1||!Array.isArray(data.profiles)||data.profiles.length>100)throw Error('Ungültige Maschinenbibliothek.');
 const profiles=data.profiles.map(profile);
 if(new Set(profiles.map(p=>p.name.toLowerCase())).size!==profiles.length)throw Error('Doppelte Profilnamen.');
 return profiles;
}
const library=profiles=>({kind:'printpilot-machines',version:1,profiles});
export function mergeLibrary(current,added){
 const names=new Set(current.map(p=>p.name.toLowerCase()));
 const merged=current.slice();
 for(const p of added){
  let name=p.name,i=2;
  while(names.has(name.toLowerCase()))name=p.name.slice(0,72)+' ('+(i++)+')';
  names.add(name.toLowerCase());merged.push({...p,name,checked:false});
 }
 return readLibrary(library(merged));
}
export function machineEditor(press,reset){
 const select=$('machineSelect'),status=$('machineStatus'),name=$('machineName'),checked=$('machineChecked');
 let saved=[],active=null,locked=false,canStore=true;
 try{const data=localStorage.getItem(storageKey);if(data)saved=readLibrary(JSON.parse(data));}
 catch{canStore=false;status.textContent='Lokaler Speicher nicht lesbar. Änderungen für diese Sitzung als JSON sichern.';}
 const chosen=()=>select.value.startsWith('u')?saved[Number(select.value.slice(1))]:select.value.startsWith('e')?examples[Number(select.value.slice(1))]:null;
 function snapshot(){
  const settings={};
  for(const key of keys){
   const el=$('impose'+key);
   if(!el.checkValidity())throw Error('Bitte Bogen- und Markeneinstellungen prüfen.');
   settings[key]=flags.includes(key)?el.checked:key in ranges?Number(el.value):el.value;
  }
  return profile({name:name.value,checked:checked.checked,settings,marks:press.getSet()});
 }
 function matches(){
  if(!active)return false;
  try{
   const p=snapshot();
   return JSON.stringify(p.settings)===JSON.stringify(active.settings)&&JSON.stringify(p.marks)===JSON.stringify(active.marks);
  }catch{return false;}
 }
 function controls(busy){
  locked=busy;
  for(const el of $('machineFields').querySelectorAll('input,button,select'))el.disabled=busy;
  $('machineApply').disabled=busy||!chosen();
  for(const k of ['machineUpdate','machineDelete'])$(k).disabled=busy||!select.value.startsWith('u');
  $('machineExport').disabled=busy||!saved.length;
  $('machineDetach').disabled=busy||!active;
  const same=matches();
  if(active&&!same)checked.checked=false;
  $('machineActive').textContent=active?active.name+' · '+(!same?'abweichende Einstellungen':active.checked?'vom Anwender geprüft':'ungeprüfte Beispiel- oder Profilwerte'):'';
 }
 function render(value=''){
  select.replaceChildren(new Option('Profil wählen',''));
  examples.forEach((p,i)=>select.append(new Option(p.name+' · Beispiel','e'+i)));
  saved.forEach((p,i)=>select.append(new Option(p.name+(p.checked?'':' · ungeprüft'),'u'+i)));
  select.value=value;controls(locked);
 }
 function persist(next,value,message){
  saved=readLibrary(library(next));
  if(canStore)try{localStorage.setItem(storageKey,JSON.stringify(library(saved)));}catch{canStore=false;}
  render(value);status.textContent=message+(canStore?'':' Nur für diese Sitzung verfügbar. JSON exportieren.');
 }
 function apply(p){
  const clean=profile(p);
  if($('imposeDuplex').value==='shared'&&(clean.settings.OffsetX||clean.settings.OffsetY))throw Error('Für Registerversatz zuerst getrennte Formen wählen.');
  for(const [key,v] of Object.entries(clean.settings)){
   const el=$('impose'+key);if(flags.includes(key))el.checked=v;else el.value=String(v);
  }
  $('imposePreset').value='custom';
  press.setSet(clean.marks);name.value=clean.name;checked.checked=clean.checked;active=clean;
  reset();status.textContent='Profil übernommen. Separaten Umschlag und Druckart prüfen.';
 }
 function handle(id,fn){$(id).onclick=()=>{try{fn();}catch(e){status.textContent=e.message;}};}
 select.onchange=()=>{
  const p=chosen();controls(locked);
  if(!p){status.textContent='';return;}
  const s=p.settings;
  status.textContent=s.W+' × '+s.H+' mm · Greifer '+s.B+' mm · Register '+s.OffsetX+' / '+s.OffsetY+' mm · '+(p.marks?.items.length||0)+' Zusatzmarken. Noch nicht übernommen.';
 };
 handle('machineApply',()=>apply(chosen()));
 handle('machineDetach',()=>{
  active=null;name.value='';checked.checked=false;select.value='';
  status.textContent='Zuordnung entfernt. Bogenwerte bleiben erhalten.';reset();
 });
 function save(update){
  const p=snapshot(),i=update?Number(select.value.slice(1)):saved.length;
  if(saved.some((v,j)=>j!==i&&v.name.toLowerCase()===p.name.toLowerCase()))throw Error('Name bereits vergeben. Profil aktualisieren oder anderen Namen wählen.');
  if(!update&&saved.length>=100)throw Error('Maximal 100 eigene Profile.');
  if(update&&!confirm('„'+saved[i].name+'“ mit den aktuellen Einstellungen überschreiben?'))return;
  const next=saved.slice();next[i]=p;active=p;name.value=p.name;
  persist(next,'u'+i,'Profil gespeichert.');reset();
 }
 handle('machineSave',()=>save(false));handle('machineUpdate',()=>save(true));
 handle('machineDelete',()=>{
  const p=chosen();if(!p||!confirm('„'+p.name+'“ aus der lokalen Bibliothek entfernen?'))return;
  if(active?.name===p.name)active=null;
  persist(saved.filter(v=>v!==p),'','Profil entfernt. Bogeneinstellungen bleiben erhalten.');reset();
 });
 handle('machineExport',()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(library(saved),null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='PrintPilot-Maschinenprofile.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 $('machineImport').onchange=async()=>{
  const file=$('machineImport').files[0];if(!file)return;
  try{
   if(file.size>1000000)throw Error('Bibliothek ist zu groß.');
   const incoming=readLibrary(JSON.parse(await file.text()));
   if(locked||!incoming.length)return;
   persist(mergeLibrary(saved,incoming),'u'+saved.length,incoming.length+' Profile importiert. Messwerte vor Ort prüfen.');
  }catch(e){status.textContent=e.message;}finally{$('machineImport').value='';}
 };
 render();
 function metadata(){
  if(!active)return null;
  if($('imposeDuplex').value==='shared'&&(Number($('imposeOffsetX').value)||Number($('imposeOffsetY').value)))throw Error('Das Maschinenprofil enthält Registerversatz. Getrennte Formen verwenden oder den Versatz auf null setzen.');
  const modified=!matches();
  return {name:active.name,checked:active.checked&&!modified,modified};
 }
 return {controls,metadata};
}
