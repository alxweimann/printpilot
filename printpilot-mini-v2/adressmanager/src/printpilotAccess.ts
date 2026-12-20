// The integrated build uses PrintPilot's existing authenticated session.
// The only network request contains no recipient, project or payment data.
export const integrated = import.meta.env.BASE_URL === '/adressmanager/';

export async function startProtectedWorkspace(mount:()=>void,unmount:()=>void){
  if(!integrated){mount();return}
  let stopped=false, mounted=false, pending=false, timer:number|undefined;
  const lock=()=>{
    if(stopped)return;
    stopped=true;
    if(timer!==undefined)window.clearInterval(timer);
    if(mounted){unmount();mounted=false}
    const holder=document.getElementById('root');
    if(holder){
      holder.replaceChildren();
      const p=document.createElement('p');p.className='pp-address-lock';p.textContent='AdressManager gesperrt. Bitte erneut anmelden und öffnen.';
      const a=document.createElement('a');a.href='/';a.textContent='Zurück zu PrintPilot';p.append(' ',a);holder.append(p);
    }
    // Destroy the complete document including outstanding import/export tasks.
    location.replace('/adressmanager/locked');
  };
  async function check(){
    if(stopped||pending)return;
    pending=true;
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),5000);
    try{
      const response=await fetch('/api/v2/adressmanager/access',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
      if(!response.ok||!response.headers.get('content-type')?.includes('application/json')||(await response.json()).allowed!==true)throw Error('Access denied');
      if(!stopped&&!mounted){mount();mounted=true}
    }catch{lock()}finally{clearTimeout(timeout);pending=false}
  }
  window.addEventListener('pagehide',()=>{
    stopped=true;
    if(timer!==undefined)window.clearInterval(timer);
    if(mounted){unmount();mounted=false}
  });
  // Back/forward cache must not restore a customer list after entitlement loss.
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check()});
  await check();
  if(!stopped)timer=window.setInterval(()=>void check(),10000);
}
