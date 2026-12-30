import {readFile} from 'node:fs/promises';
const files='preflight_help.mjs actions.mjs app.js bleed_ui.mjs color_ui.mjs impose_ui.mjs index.html machine_ui.mjs manual_ui.mjs object_state.mjs object_ui.mjs overlay.mjs press_color.mjs press_ui.mjs style.css'.split(' ');
export async function buildPdfStudioAssets(){
 const assets={'/pdf-studio/connection.mjs':await readFile(new URL('../src/pdf-connection-21.mjs',import.meta.url),'utf8')};
 for(const file of files){
  let body=await readFile(new URL('../../pdf-studio/web/'+file,import.meta.url),'utf8');
  if(file==='index.html'){
   body=body.replaceAll('href="/','href="/pdf-studio/').replaceAll('src="/','src="/pdf-studio/')
    .replace('<header>','<header><a class="ppBack" href="/">‹ PrintPilot</a>')
    .replace('</body>',`<dialog id="ppPair" aria-labelledby="ppTitle">
     <a class="ppBack" href="/">‹ PrintPilot</a><h2 id="ppTitle">PDF Studio verbinden</h2>
     <p>Starte den PDF-Dienst auf diesem Rechner mit Start.cmd (Windows) oder Start.command (Mac). Lass das Fenster geöffnet.</p>
     <p>Erlaube dem Browser bei Nachfrage den lokalen Zugriff. Die PDFs werden auf diesem Rechner verarbeitet.</p>
     <label for="ppCode">Code aus dem Startfenster</label>
     <input id="ppCode" type="password" maxlength="32" autocomplete="off" autofocus>
     <button id="ppConnect" class="button primary">Verbinden</button>
     <p role="status" id="ppStatus"></p></dialog></body>`);
   if(!body.includes('id="ppPair"'))throw Error('Missing connection dialog');
  }else if(file==='style.css'){
   body+='\n.ppBack{color:inherit;text-decoration:underline}#ppPair{width:min(420px,88vw);margin:auto;padding:26px;border:0;border-radius:14px;background:#172236;color:#f4f7ff;line-height:1.55}#ppPair::backdrop{background:#081020cf}#ppPair p,#ppPair h2{margin:14px 0}#ppCode{display:block;width:100%;margin:8px 0 16px;padding:10px}#ppStatus{color:#ffcca3}';
  }else body="import {studioFetch as fetch,studioStorage as localStorage} from './connection.mjs';\n"+body;
  assets['/pdf-studio/'+file]=body;
 }
 return assets;
}
