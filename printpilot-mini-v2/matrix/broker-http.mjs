// Candidate server boundary. Mount only behind verified Cloudflare Access.
// The caller must pass the trusted runtime context, not a browser identity.
const cookieName='__Host-pp-matrix-binding';
const paths=new Set(['begin','exchange','authorize','confirm-store','retire-device','reset-device']);
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
const response=(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{...headers,...extra}});
const deny=(status=403)=>response({allowed:false},status);
export function makeMatrixBrokerHttp(broker,appOrigin,{lifecycle}={}){
 if(new URL(appOrigin).origin!==appOrigin||!appOrigin.startsWith('https://'))throw Error('Invalid app origin');
 return async(request,ctx)=>{
  try{
   const url=new URL(request.url),action=url.pathname.replace(/^\/api\/matrix\//,'');
   if(url.origin!==appOrigin||!paths.has(action)||url.search||request.method!=='POST'||request.headers.get('origin')!==appOrigin||request.headers.get('x-requested-with')!=='PrintPilot'||!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return deny();
   if(typeof ctx?.access?.getIdentity!=='function')return deny();
   const identity=await ctx.access.getIdentity(),email=identity?.email;
   if(typeof email!=='string'||!email.trim()||email.length>254)return deny();
   const cookies=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName+'='));
   if(cookies.length>1)return deny();
   const bindingId=cookies[0]?.slice(cookieName.length+1);
   if(cookies.length&&(!bindingId||!/^[a-f0-9-]{36}$/i.test(bindingId)))return deny();
   const context={email,bindingId};
   const reader=request.body?.getReader();if(!reader)return deny(400);
   const decoder=new TextDecoder('utf-8',{fatal:true});let body='',length=0;
   while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>12288){await reader.cancel();return deny(413)}body+=decoder.decode(value,{stream:true})}
   body+=decoder.decode();const payload=JSON.parse(body);
   if(!payload||Array.isArray(payload)||typeof payload!=='object')return deny(400);
   const expected=action==='exchange'?['state','loginToken']:[];
   if(Object.keys(payload).length!==expected.length||expected.some(k=>typeof payload[k]!=='string'))return deny(400);
   if(action==='begin'){
    if(lifecycle){
     // user_uuid is only used when the operator explicitly confirms that it
     // matches the immutable subject emitted by the configured Matrix IdP.
     const result=await lifecycle.ensureAccount({email,subject:identity.user_uuid});
     if(result.status!=='active')return deny(result.status==='busy'?503:403);
    }
    const result=await broker.begin(context);return result.allowed?response(result):deny()
   }
   if(lifecycle&&!await lifecycle.ownsIdentity({email,subject:identity.user_uuid}))return deny();
   if(action==='retire-device'||action==='reset-device'){
    if(!lifecycle||!bindingId)return deny();
    const result=action==='retire-device'?await lifecycle.revokeDevice(email,bindingId):
     {status:(await lifecycle.devices(email)).find(d=>d.bindingId===bindingId)?.status};
    if(result.status!=='revoked')return deny(409);
    return response({allowed:true},200,{'set-cookie':cookieName+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'});
   }
   if(action==='exchange'){
    const result=await broker.exchange(context,payload);if(!result.allowed)return deny();
    return response(result.grant,200,{'set-cookie':cookieName+'='+result.bindingId+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000'});
   }
   const result=await (action==='authorize'?broker.authorize(context):broker.confirmStore(context));
   return result.allowed?response(result):deny();
  }catch{return deny()}
 };
}
