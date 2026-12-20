// Device passphrase is a local unlock factor, distinct from Matrix auth and
// from the personal recovery key. Only the runtime receives the entered value.
export function promptDevicePassphrase(doc,{existing,lifecycle=globalThis.window}={}){
 return new Promise(resolve=>{
  const el=(tag,text)=>{const n=doc.createElement(tag);if(text)n.textContent=text;return n};
  const dialog=el('dialog'),heading=el('h2',existing?'Messenger entsperren':'Gerät schützen');
  const help=el('p',existing?'Gib deine lokale Geräte-Passphrase ein.':'Wähle eine separate, lange Passphrase (mindestens 16 Zeichen). Sie schützt die lokale Schlüsselablage. Sie ist nicht dein Wiederherstellungsschlüssel.');
  const fields=[];
  const field=label=>{
   const wrapper=el('label',label),input=el('input');input.type='password';input.autocomplete='off';input.spellcheck=false;input.autocapitalize='off';input.minLength=16;input.maxLength=1024;
   wrapper.className='field';wrapper.append(input);fields.push(input);return wrapper;
  };
  const error=el('p');error.setAttribute('role','alert');
  const submit=el('button',existing?'Entsperren':'Gerät schützen'),cancel=el('button','Abbrechen');
  submit.type=cancel.type='button';submit.className=cancel.className='btn';
  let finished=false;
  function finish(value){
   if(finished)return;finished=true;for(const f of fields)f.value='';
   lifecycle?.removeEventListener('pagehide',abort);dialog.close();dialog.remove();resolve(value);
  }
  const abort=()=>finish(null);
  submit.onclick=()=>{
   const value=fields[0].value;
   if(value.length<16||value.length>1024){error.textContent='Mindestens 16 Zeichen erforderlich.';return}
   if(!existing&&value!==fields[1].value){error.textContent='Die Passphrasen stimmen nicht überein.';return}
   finish(value);
  };
  cancel.onclick=abort;dialog.oncancel=e=>{e.preventDefault();abort()};dialog.onclose=abort;dialog.setAttribute('aria-label',heading.textContent);
  dialog.append(heading,help,field('Geräte-Passphrase'));
  if(!existing)dialog.append(field('Passphrase wiederholen'));
  dialog.append(error,submit,cancel);doc.body.append(dialog);lifecycle?.addEventListener('pagehide',abort);dialog.showModal();
 });
}
