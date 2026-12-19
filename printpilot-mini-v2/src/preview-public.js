import {messengerHtml} from './messenger-ui.js';
import {purchaseHtml} from './purchase-ui.js';
// Isolated public design demo only: no D1, no authentication, no customer data, no writes.
// Do not use this route for real orders or finishing operations.
import {materialHtml} from './material-ui.js';
import {productionPreview21Html} from './production-preview-21.js';

const marker='Promise.all([fetch("/api/v2/jobs"';
const start=productionPreview21Html.indexOf(marker);
const end=productionPreview21Html.lastIndexOf('})();');
if(start<0||end<=start)throw new Error('Production preview structure changed: refuse to publish demo');
const demoScript=`
var base=monday(new Date());
function demoJob(n,day,delta,state,product,customer,quantity,machine,steps,hint){
 return {id:String(27000+n),date:ymd(add(base,day)),dueDate:ymd(add(new Date(),delta)),
 customer:customer,product:product,quantity:quantity,machine:machine,
 status:state,steps:steps,hint:hint||"",notes:"",fixed:false,archived:false};
}
all=[
demoJob(145,0,3,"In Produktion","Flyer DIN lang · 4/4","Musterkunde GmbH","600","Xerox Iridesse",["Schneiden","Falzen","Verpacken"],"Von 600 Stück bitte 100 Stück auf A4 falzen."),
demoJob(146,0,10,"Freigegeben","Broschüre A4 · 24 Seiten","Beispielverlag","1.200","Xerox Iridesse",["Falzen","Heften"]),
demoJob(147,1,1,"Wartet auf Freigabe","Visitenkarten 85 × 55","Musteragentur","500","Xerox Iridesse",["Schneiden"],"Vor Produktion Freigabe prüfen."),
demoJob(148,1,6,"In Produktion","Plakate DIN A2","Demo-Kunde","150","Mimaki CJV150",["Schneiden"]),
demoJob(149,2,0,"Weiterverarbeitung","Folder DIN A4 · 6 Seiten","Musterverein","2.000","Xerox Iridesse",["Rillen","Falzen","Verpacken"],"50 Exemplare ungefalzt zurücklegen."),
demoJob(150,2,14,"Neu / ungeprüft","Briefpapier 4/0","Mustermann GmbH","5.000","Xerox Iridesse",["Schneiden"]),
demoJob(151,3,2,"Freigegeben","Aufkleber konturgeschnitten","Musterdesign","300","Roland VG3-540",["Konturschnitt"]),
demoJob(152,4,-1,"Problem / Verzögerung","Roll-up 85 × 200","Testfirma","4","Mimaki CJV150",["Konfektionieren"],"Liefertermin prüfen."),
demoJob(153,4,8,"Fertig","Flyer DIN A5 · 4/4","Beispielbetrieb","2.500","Xerox Iridesse",["Schneiden","Verpacken"])
];
all[1].fixed=true; // fictional FIX example only
finishing=new Map([
 ["27145:0",{completed:1,actor_initials:"AW",changed_at:"2026-12-19 09:15:00"}],
 ["27149:0",{completed:1,actor_initials:"MW",changed_at:"2026-12-19 10:42:00"}]
]);
canCheck=true;canComment=true;isAdmin=false;
commentCache.set("27145",[
 {id:"demo-c1",actor_initials:"AW",message:"Bitte 100 Exemplare separat auf A4 falzen.",created_at:"2026-12-19 08:14:00"},
 {id:"demo-c2",actor_initials:"MW",message:"Druck ist fertig. Wir legen die 100 Stück separat bereit.",created_at:"2026-12-19 09:06:00"}
]);
commentCache.set("27149",[
 {id:"demo-c3",actor_initials:"MW",message:"50 Exemplare bitte ungefalzt lassen.",created_at:"2026-12-19 10:15:00"}
]);
loadComments=function(id,providedFeed){
 var items=commentCache.get(String(id))||[];
 var feed=providedFeed||document.getElementById("commentsFeed");
 if(detailId===String(id)&&feed)paintComments(feed,items);
};
postComment=async function(id,message){
 var entry={id:"local-"+Date.now(),job_id:String(id),actor_initials:"DEMO",message:message,created_at:new Date().toISOString()};
 var items=commentCache.get(String(id))||[];items.push(entry);commentCache.set(String(id),items);
 return {comment:entry};
};
toggleStep=function(id,index,completed){
 finishing.set(id+":"+index,{completed:completed?1:0,actor_initials:"DEMO",changed_at:""});
 render();
};
// The public demo deliberately does NOT call the live finishing API.
// Capture taps at the board level, independent of regenerated card onclick handlers.
board.addEventListener("click",function(event){
 var button=event.target.closest("button.step");
 if(!button||!board.contains(button))return;
 event.preventDefault();event.stopPropagation();
 var id=button.dataset.jobId,index=Number(button.dataset.stepIndex);
 if(!id||!Number.isInteger(index))return;
 var current=finishing.get(id+":"+index);
 toggleStep(id,index,!(current&&current.completed===1));
},true);
document.getElementById("notice").textContent="ÖFFENTLICHE DESIGNVORSCHAU · Erfundene Musteraufträge. Runde Häkchen und Auftragskommentare lassen sich ausprobieren. Änderungen sind nur temporär im Browser und werden nicht gespeichert.";
render();
`;
const html=productionPreview21Html.slice(0,start)+demoScript+productionPreview21Html.slice(end);
export default {
 async fetch(request){
  const u=new URL(request.url);
  if(u.pathname!=='/'&&u.pathname!=='/preview-21'&&u.pathname!=='/materials'&&u.pathname!=='/purchases'&&u.pathname!=='/messenger')return new Response('Nicht gefunden',{status:404});
  if(request.method!=='GET')return new Response('Methode nicht erlaubt',{status:405});
  return new Response(u.pathname==='/materials'?materialHtml(true):u.pathname==='/purchases'?purchaseHtml(true):u.pathname==='/messenger'?messengerHtml(true):html,{headers:{
   'content-type':'text/html; charset=utf-8',
   'cache-control':'no-store',
   'content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; img-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
   'x-content-type-options':'nosniff','referrer-policy':'no-referrer'
  }});
 }
};
