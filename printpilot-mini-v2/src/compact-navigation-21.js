// Presentation-only rearrangement after module permissions are applied.
export function compactTimelineNavigation(content,superadmin){
 const start=content.indexOf('<div class="topbar">'),end=content.indexOf('\n<div class="notice"',start);
 if(start<0||end<0)return content;
 const old=content.slice(start,end);
 const button=id=>old.match(new RegExp('<button\\b[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?<\\/button>'))?.[0]||'';
 const label=id=>old.match(new RegExp('<label\\b[^>]*>[^<]*<input\\b[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?<\\/label>'))?.[0]||'';
 const links=[...old.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
 const navButton=(id,txt)=>button(id)?'<button type="button" class="pp-nav-item" id="'+id+'">'+txt+'</button>':'';
 const navLinks=links.map(m=>'<a class="pp-nav-item" href="'+m[1]+'">'+m[2]+'</a>').join('');
 const adminLink=superadmin?'<a class="pp-nav-item pp-settings" href="/settings">Modulverwaltung · SUPERADMIN</a>':'';
 const sidebar='<aside class="sidebar pp-sidebar" id="ppSidebar"><div class="pp-brand-row"><div class="brand">PRINTPILOT<small>2.1 TEST · Musterdaten</small></div><button type="button" id="ppNavClose" class="pp-nav-close" aria-label="Menü schließen">×</button></div><nav id="ppModuleNav" aria-label="Hauptnavigation"><a class="pp-nav-item pp-current" href="/" aria-current="page">Produktionsplanung</a>'+navButton('showOrderList','Aufträge')+navButton('showMachines','Maschinen')+navLinks+adminLink+'</nav></aside><button id="ppNavBackdrop" type="button" aria-label="Menü schließen" tabindex="-1" hidden></button>';
 const filters=label('showPeriodicals')+label('showPersonnel')+'<label class="pp-filter-label"><input type="checkbox" id="showCapacity" checked> Maschinenauslastung</label>'+button('enableOrderAlerts');
 const create=button('newOrder').replace('>+ Neuer Auftrag<',' aria-label="+ Neuer Auftrag">+ Auftrag<');
 const unread=button('unreadOverview').replace(/>Kommentare\s*<span/,'><span class="pp-comment-icon" aria-hidden="true">💬</span><span');
 const lock=button('timelineLock').replace('aria-pressed="false"','aria-pressed="false" aria-label="Verschieben gesperrt" title="Aufträge zum Verschieben entsperren"').replace('>🔒 Verschieben<','>🔒<');
 const toolbar='<div class="pp-toolbar"><div class="pp-date-controls" aria-label="Zeitraum"><div class="pp-segment pp-period">'+button('prev')+button('today')+button('next')+'</div><div class="pp-segment pp-view" aria-label="Zeitraumansicht">'+button('week')+button('day')+'</div></div><div class="pp-action-controls">'+create+unread+lock+'<details class="pp-filter" id="ppFilter"><summary aria-label="Ansicht und Filter">Ansicht <span aria-hidden="true">⌄</span></summary><div class="pp-filter-menu">'+filters+'</div></details></div></div>';
 const header='<header class="topbar pp-topbar"><div class="pp-heading-row"><div class="heading"><span class="pp-test-label">2.1 TEST · Musterdaten</span><h1>Produktionsplanung</h1><p id="subtitle">Wochenansicht</p></div><button type="button" id="ppNavToggle" aria-controls="ppSidebar" aria-expanded="false" aria-label="Menü öffnen"><span aria-hidden="true">☰</span></button></div>'+toolbar+button('timelineView')+button('boardView')+'</header>'+(old.includes('id="moveFeedback"')?'<div id="moveFeedback" class="pp-move-toast" role="status" hidden></div>':'');
 content=content.slice(0,start)+header+content.slice(end);
 content=content.replace(/<aside class="sidebar">[\s\S]*?<\/aside>/,sidebar);
 // Exactly one functioning control per action. Remove obsolete sidebar handler references.
 content=content.replace('orderEl("sidebarOrders").onclick=function(){showOrders()};','').replace('pl("machinesNav").onclick=function(){showMachines()};','');
 content=content.replace('this.textContent=timelineUnlocked?"🔓 Verschieben aktiv":"🔒 Verschieben";','this.textContent=timelineUnlocked?"🔓":"🔒";this.setAttribute("aria-label",timelineUnlocked?"Verschieben aktiv":"Verschieben gesperrt");this.title=timelineUnlocked?"Verschieben wieder sperren":"Aufträge zum Verschieben entsperren";');
 content=content.replace('moveFeedback(timelineUnlocked?"Griff am Auftrag ziehen · Zum Scrollen außerhalb des Griffs wischen.":"");','moveFeedback(timelineUnlocked?"Ziehgriff am Auftrag verwenden.":"");')
 .replace('function moveFeedback(message){var x=pl("moveFeedback");x.hidden=!message;x.textContent=message}','var moveToastTimer;function moveFeedback(message){var x=pl("moveFeedback");clearTimeout(moveToastTimer);x.hidden=!message;x.textContent=message;if(message&&message!=="Speichere …")moveToastTimer=setTimeout(function(){x.hidden=true},3500)}');
 content=content.replace('</style>',`
 .dark-timeline .layout{grid-template-columns:218px minmax(0,1fr)}
 .dark-timeline .pp-sidebar{padding:21px 13px;min-width:0}
 .pp-brand-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:22px}
 .pp-sidebar .brand{margin:0 6px;font-size:19px;letter-spacing:-.4px}.pp-sidebar .brand:before{content:none}.pp-sidebar .brand small{display:block;font-size:10px;letter-spacing:0;color:#9eb3c8;margin-top:3px}
 #ppModuleNav{display:flex;flex-direction:column;gap:3px}
 .pp-nav-item{display:flex;width:100%;min-height:44px;align-items:center;text-align:left;background:transparent;color:#becbdb;border:0;border-radius:7px;padding:10px 12px;font:inherit;font-size:13px;font-weight:600;text-decoration:none;overflow-wrap:anywhere;cursor:pointer}
 .pp-nav-item:hover,.pp-nav-item:focus-visible{background:#263549;color:#f0f5ff}.pp-current{background:#243951;color:#e3efff;font-weight:750}.pp-settings{border-top:1px solid #293849;border-radius:0;margin-top:12px;padding-top:14px;font-size:12px;color:#a6e7d4}
 #ppNavToggle,#ppNavClose,#ppNavBackdrop{display:none}
 .dark-timeline .pp-topbar{display:block;margin:0 0 16px;padding:0 0 14px;border-bottom:1px solid #2c394b;isolation:auto}
 .dark-timeline .pp-topbar:before{display:none}
 .pp-heading-row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}
 .pp-heading-row .heading{min-width:0}.pp-heading-row .heading h1{font-size:clamp(20px,3vw,26px);font-weight:760;line-height:1.15;letter-spacing:-.5px}
 .pp-heading-row .heading p{margin:5px 0 0;color:#aebdd0;font-size:13px}
 .pp-test-label{display:none;color:#9fb0c4;font-size:10px;font-weight:650;margin-bottom:4px}
 .pp-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px 16px;flex-wrap:wrap}
 .pp-date-controls,.pp-action-controls{display:flex;align-items:center;gap:8px;min-width:0}
 .pp-segment{display:flex;align-items:center;gap:2px;background:#1a2535;border:1px solid #344357;border-radius:8px;padding:3px}
 .dark-timeline .pp-toolbar .btn,.pp-filter summary,#ppNavToggle,#ppNavClose{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:44px;min-width:44px;border:1px solid #3c4c62;border-radius:7px;background:#253448;color:#dce7f7;padding:8px 11px;font-size:13px;font-weight:650;line-height:1.2;white-space:nowrap;box-shadow:none;text-decoration:none;cursor:pointer}
 .dark-timeline .pp-toolbar .pp-segment .btn{min-height:38px;min-width:40px;border:0;background:transparent;color:#c7d4e5;box-shadow:none}
 .dark-timeline .pp-toolbar .pp-segment .btn.selected{background:#a9c5e0;color:#182a3b}
 .dark-timeline .pp-toolbar #newOrder{background:#a9c5e0;color:#182a3b;border-color:#a9c5e0;font-weight:750}
 .dark-timeline .pp-toolbar #timelineLock[aria-pressed=true]{background:#ffd28b;color:#35250e;border-color:#ffd28b}
 .dark-timeline .pp-toolbar #timelineLock{font-size:17px}
 .pp-comment-icon{font-size:15px;line-height:1}
 .pp-filter{position:relative;min-width:0}.pp-filter summary{list-style:none;user-select:none}.pp-filter summary::-webkit-details-marker{display:none}.pp-filter[open] summary{background:#3a4b64}
 .pp-filter-menu{position:absolute;z-index:20;right:0;top:calc(100% + 7px);width:230px;max-width:calc(100vw - 28px);display:grid;gap:6px;padding:10px;background:#1c293b;border:1px solid #42536b;border-radius:10px;box-shadow:0 10px 26px #0007}
 .pp-filter-menu label{display:flex;align-items:center;gap:9px;min-height:42px;padding:6px;font-size:13px;color:#d6e2f2;cursor:pointer}.pp-filter-menu input{width:18px;height:18px;accent-color:#9fc5e4;flex:none}
 .pp-filter-menu .btn{white-space:normal!important;text-align:left!important;justify-content:flex-start!important;min-height:42px!important;font-size:12px!important}.pp-filter-menu .btn[hidden]{display:none}
 .pp-move-toast{position:fixed;z-index:40;bottom:calc(14px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);width:max-content;max-width:calc(100% - 24px);box-shadow:0 6px 24px #0008;background:#2c4056;border:1px solid #58708a;color:#ecf4ff;padding:11px 15px;border-radius:9px;font-size:13px;font-weight:650;pointer-events:none}
 .pp-move-toast[hidden],.pp-topbar [hidden],#notice[hidden],body.pp-hide-capacity .machine-capacity{display:none!important}
 .dark-timeline .legend{font-size:10px;gap:6px 12px;margin:0 0 14px;padding:0;color:#a1b0c1}
 .pp-topbar #timelineView,.pp-topbar #boardView{display:none!important}
 @media(max-width:1050px){
  .dark-timeline .layout{display:block;min-height:100vh}
  .dark-timeline .pp-sidebar{display:none;position:fixed;z-index:52;left:0;top:0;bottom:0;width:min(290px,calc(100vw - 42px));max-width:100%;overflow:auto;box-shadow:8px 0 32px #0008;padding:18px 14px max(16px,env(safe-area-inset-bottom,0px))}
  body.pp-nav-open .pp-sidebar{display:block}body.pp-nav-open{overflow:hidden}
  #ppNavBackdrop:not([hidden]){display:block;position:fixed;z-index:51;inset:0;background:#050a12b5;border:0;width:100%;height:100%;padding:0}
  #ppNavToggle,#ppNavClose{display:inline-flex;font-size:24px;padding:0;flex:0 0 44px}
  .pp-test-label{display:block}
 }
 @media(min-width:1051px){#ppNavToggle,#ppNavClose,#ppNavBackdrop{display:none!important}}
 @media(max-width:600px){
  .dark-timeline .content{padding:12px 12px 32px}
  .dark-timeline .pp-topbar{padding:0 0 11px;margin-bottom:11px}
  .pp-heading-row{margin-bottom:11px}.pp-heading-row .heading h1{font-size:21px}.pp-heading-row .heading p{font-size:12px;margin-top:4px}
  .pp-toolbar{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
  .pp-date-controls{display:grid;grid-template-columns:1fr 1fr;gap:7px}.pp-segment{justify-content:space-between}.pp-date-controls .pp-segment .btn{flex:1;padding:5px 6px;min-width:0;font-size:13px}
  .pp-period #prev,.pp-period #next{flex:0 0 35px;font-size:21px}.pp-period #today{flex:1}
  .pp-action-controls{display:flex;gap:6px}.pp-action-controls #newOrder{flex:1;min-width:0;padding:8px;font-size:13px}.pp-action-controls #unreadOverview{flex:0 0 auto;padding:8px;min-width:48px}.pp-action-controls .pp-filter{flex:0 0 auto}.pp-filter summary{padding:8px;gap:4px}.pp-action-controls #timelineLock{padding:7px;min-width:44px}
  .pp-filter-menu{width:230px}
 }
 @media(max-width:345px){.pp-heading-row .heading h1{font-size:19px}.pp-action-controls{gap:4px}.pp-action-controls #newOrder{font-size:12px}.pp-filter summary{font-size:12px;padding:7px}.pp-period #prev,.pp-period #next{flex-basis:30px}}
 </style>`);
 const script=`
 var ppToggle=document.getElementById("ppNavToggle"),ppClose=document.getElementById("ppNavClose"),ppBackdrop=document.getElementById("ppNavBackdrop"),ppSidebar=document.getElementById("ppSidebar"),ppFilter=document.getElementById("ppFilter");
 function ppMenu(open,restore){document.body.classList.toggle("pp-nav-open",open);ppToggle.setAttribute("aria-expanded",String(open));ppToggle.setAttribute("aria-label",open?"Menü schließen":"Menü öffnen");ppBackdrop.hidden=!open;if(open){ppSidebar.setAttribute("role","dialog");ppSidebar.setAttribute("aria-modal","true");ppSidebar.setAttribute("aria-label","Hauptnavigation");ppFilter.open=false;ppClose.focus()}else{ppSidebar.removeAttribute("role");ppSidebar.removeAttribute("aria-modal");ppSidebar.removeAttribute("aria-label");if(restore)ppToggle.focus()}}
 ppToggle.onclick=function(){ppMenu(!document.body.classList.contains("pp-nav-open"),false)};ppClose.onclick=function(){ppMenu(false,true)};ppBackdrop.onclick=function(){ppMenu(false,true)};
 document.getElementById("ppModuleNav").addEventListener("click",function(e){if(e.target.closest("button,a")&&document.body.classList.contains("pp-nav-open"))ppMenu(false,false)});
 document.addEventListener("keydown",function(e){if(e.key==="Escape"&&document.body.classList.contains("pp-nav-open")){e.preventDefault();ppMenu(false,true);return}if(e.key==="Escape"&&ppFilter.open){ppFilter.open=false;ppFilter.querySelector("summary").focus()}if(e.key==="Tab"&&document.body.classList.contains("pp-nav-open")){var nodes=Array.from(ppSidebar.querySelectorAll("button,a")).filter(function(x){return !x.hidden});var first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
 document.addEventListener("click",function(e){if(ppFilter.open&&!ppFilter.contains(e.target))ppFilter.open=false});
 window.addEventListener("resize",function(){if(innerWidth>1050&&document.body.classList.contains("pp-nav-open"))ppMenu(false,false)});
 document.getElementById("showCapacity").onchange=function(){document.body.classList.toggle("pp-hide-capacity",!this.checked)};
 var ppNotice=document.getElementById("notice");function ppNoticeState(){ppNotice.hidden=ppNotice.textContent.startsWith("2.1-Testversion:")}new MutationObserver(ppNoticeState).observe(ppNotice,{childList:true,characterData:true,subtree:true});ppNoticeState();
 `;
 return content.replace('Promise.all([fetch("/api/v2/jobs"',script+'\nPromise.all([fetch("/api/v2/jobs"');
}
