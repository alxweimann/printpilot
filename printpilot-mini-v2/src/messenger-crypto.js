// Test-pilot server-side authenticated encryption. NOT end-to-end encryption.
// Only a separately configured test Worker may decrypt; D1 contains ciphertext, not the keyring.
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const keyIdOK=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,32}$/.test(id);
function bytes64(v){return Uint8Array.from(atob(v),x=>x.charCodeAt(0))}
function b64(v){return btoa(String.fromCharCode(...new Uint8Array(v)))}
export async function testKeyring(env){
 if(env.MESSENGER_TEST_MODE!=='isolated-test-only'||typeof env.MESSENGER_TEST_KEYS!=='string')return null;
 try{
  const c=JSON.parse(env.MESSENGER_TEST_KEYS);
  if(!c||!keyIdOK(c.active)||!c.keys||typeof c.keys!=='object'||Array.isArray(c.keys))return null;
  const entries=Object.entries(c.keys);
  if(entries.length<1||entries.length>8||!entries.some(([id])=>id===c.active))return null;
  const keys=new Map(),seen=new Set();
  for(const [id,hex] of entries){
   if(!keyIdOK(id)||typeof hex!=='string'||!/^[a-fA-F0-9]{64}$/.test(hex))return null;
   const canonical=hex.toLowerCase();if(seen.has(canonical))return null;seen.add(canonical);
   const raw=Uint8Array.from(hex.match(/../g),s=>parseInt(s,16));
   keys.set(id,await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt','decrypt']));
  }
  return {active:c.active,keys};
 }catch{return null}
}
function aad(context,keyId){return encoder.encode(JSON.stringify(['printpilot-messenger-test-v1',keyId,...context]))}
export async function seal(ring,plain,context){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const box=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(context,ring.active),tagLength:128},ring.keys.get(ring.active),encoder.encode(plain));
 return {box:b64(box),nonce:b64(iv),key_id:ring.active};
}
export async function unseal(ring,row,context){
 const key=ring.keys.get(row.key_id);if(!key)throw Error('Messenger-Schlüssel nicht verfügbar');
 const iv=bytes64(row.nonce);if(iv.byteLength!==12)throw Error('Ungültiger Nachrichtenumschlag');
 const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad(context,row.key_id),tagLength:128},key,bytes64(row.box));
 return decoder.decode(clear);
}
