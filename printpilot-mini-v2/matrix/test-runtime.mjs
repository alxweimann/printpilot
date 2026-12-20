// Disabled unless *all* isolated configuration is explicitly supplied.
// MATRIX_TEST_IDP_SUBJECT_CONFIRMED means Access user_uuid is the same stable
// subject provided by the configured Synapse OIDC IdP. Do not infer this.
import {marker,validMatrixConfig} from './authorization-db.mjs';
import {makeSynapseRevocationClient,makeMatrixTokenClient} from './matrix-server-api.mjs';
import {makeMatrixLifecycle} from './lifecycle.mjs';
import {makeMatrixLoginBroker} from './login-broker.mjs';
import {makeMatrixBrokerHttp} from './broker-http.mjs';
import {makeMatrixAdminHttp} from './admin-http.mjs';
import {matrixMessengerHtml} from './chat-shell.mjs';
import {matrixAdminHtml} from './admin-ui.mjs';
export function makeMatrixTestRuntime(env,appOrigin){
 if(env.PRINTPILOT_TEST_ENV!==marker||env.MATRIX_TEST_ENABLE!==marker||env.MATRIX_TEST_IDP_SUBJECT_CONFIRMED!==marker||!env.DB||!env.MATRIX_ASSETS||typeof env.MATRIX_ASSETS.fetch!=='function'||!env.MATRIX_ADMIN_TOKEN)return null;
 const config={homeserver:env.MATRIX_HOMESERVER,serverName:env.MATRIX_SERVER_NAME,provider:env.MATRIX_SSO_PROVIDER,appOrigin};
 if(!validMatrixConfig(config))return null;
 const admin=makeSynapseRevocationClient({...config,adminToken:env.MATRIX_ADMIN_TOKEN});
 const service=makeMatrixLifecycle(env.DB,admin,config);
 const broker=makeMatrixLoginBroker(env.DB,makeMatrixTokenClient(config),config);
 const http=makeMatrixBrokerHttp(broker,appOrigin,{lifecycle:service}),adminHttp=makeMatrixAdminHttp(service,appOrigin,env.DB);
 const shell=()=>{
  const origin=config.homeserver; // validated URL origin; attribute-safe
  const html=matrixMessengerHtml().replace('</head>','<style>.topbar{flex-wrap:wrap;gap:8px}.topbar>div:first-child{flex:1 1 180px} @media(max-width:760px){.topbar>div:first-child{flex-basis:100%}.topbar .btn{font-size:12px;padding:8px 10px}}</style><meta name="matrix-homeserver" content="'+origin+'"></head>').replace('<button id="matrixSecurity"','<button id="matrixStart" class="btn" type="button">Anmelden</button><button id="matrixReset" class="btn" type="button">Widerrufenes Gerät ersetzen</button><button id="matrixSecurity"').replace('</body>','<script type="module" src="/matrix-assets/app.js"></script></body>');
  return new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; connect-src 'self' "+origin+"; img-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
 };
 return Object.freeze({service,http,adminHttp,shell,adminHtml:matrixAdminHtml,async asset(request){
  const u=new URL(request.url);
  if(request.method!=='GET'||u.search||!/^\/matrix-assets\/(?:app\.js|pkg\/matrix_sdk_crypto_wasm_bg\.wasm)$/.test(u.pathname))return new Response(null,{status:404});
  const response=await env.MATRIX_ASSETS.fetch(request);
  if(!response.ok)return new Response(null,{status:404});
  return new Response(response.body,{headers:{'content-type':u.pathname.endsWith('.wasm')?'application/wasm':'text/javascript; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
 }});
}
