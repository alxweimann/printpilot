// Browser candidate for the future protected /matrix-login page.
// Load no third-party resources there, set Referrer-Policy: no-referrer,
// and clean the callback URL before triggering any network requests.
export function readMatrixLoginCallback(location,history){
 const url=new URL(location.href);
 if(url.pathname!=='/matrix-login')return null;
 const states=url.searchParams.getAll('state'),tokens=url.searchParams.getAll('loginToken');
 history.replaceState(null,'',url.pathname);
 if(states.length!==1||tokens.length!==1||!/^[a-f0-9-]{36}$/i.test(states[0])||!tokens[0]||tokens[0].length>8192)return null;
 return {state:states[0],loginToken:tokens[0]};
}
export function makeBrowserMatrixBroker({homeserver,fetcher=globalThis.fetch}={}){
 const base=new URL(homeserver);
 if(base.protocol!=='https:'||base.origin!==homeserver)throw Error('Invalid Matrix origin');
 async function post(action,body={}){
  const r=await fetcher('/api/matrix/'+action,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'content-type':'application/json','x-requested-with':'PrintPilot'},body:JSON.stringify(body)});
  if(!r.ok)return {allowed:false};
  const data=await r.json();return data?.allowed===true?data:{allowed:false};
 }
 return Object.freeze({
  async begin(){
   const data=await post('begin');if(!data.allowed)return data;
   const url=new URL(data.ssoUrl);
   if(url.origin!==homeserver||url.pathname!=='/_matrix/client/v3/login/sso/redirect')return {allowed:false};
   return {allowed:true,ssoUrl:url.href};
  },
  // Keep the result in memory; never store the token in browser storage.
  async exchange(callback){return post('exchange',callback)},
  async authorize(){return post('authorize')},
  async confirmStore(){return post('confirm-store')},
  async retireDevice(){return post('retire-device')},
  async resetDevice(){return post('reset-device')}
 });
}
