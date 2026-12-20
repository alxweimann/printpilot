// Matrix SDK v45.4.0 verification interface. QR bytes remain local.
export function makeVerificationFlow(request, userId, deviceId){
 if(!request?.isSelfVerification||request.otherUserId!==userId||request.otherDeviceId!==deviceId)
  throw Error('Unexpected verification peer');
 let active=null,closed=false;
 function ensure(){if(closed||!request.pending)throw Error('Verification no longer pending')}
 function attach(verifier){
  if(active)throw Error('Verification already started');
  active=verifier;
  const completion=Promise.resolve().then(()=>verifier.verify()).finally(()=>{closed=true});
  return Object.freeze({
   completion,
   sas(){const c=verifier.getShowSasCallbacks();return c?{decimal:c.sas.decimal,emoji:c.sas.emoji}:null},
   async confirmSas(){ensure();const c=verifier.getShowSasCallbacks();if(!c)throw Error('No SAS challenge');await c.confirm()},
   mismatch(){ensure();const c=verifier.getShowSasCallbacks();if(!c)throw Error('No SAS challenge');c.mismatch()},
   qrConfirmationPending(){return !!verifier.getReciprocateQrCodeCallbacks()},
   confirmQr(){ensure();const c=verifier.getReciprocateQrCodeCallbacks();if(!c)throw Error('No QR challenge');c.confirm()}
  });
 }
 return Object.freeze({
  async accept(){ensure();if(request.initiatedByMe)throw Error('Not an incoming request');await request.accept()},
  async startSas(){ensure();if(active||!request.otherPartySupportsMethod('m.sas.v1'))throw Error('SAS unavailable');return attach(await request.startVerification('m.sas.v1'))},
  async generateQr(){ensure();if(active)throw Error('Verification already started');const data=await request.generateQRCode();if(!data)throw Error('QR unavailable');return data},
  async scanQr(bytes){ensure();if(active||!(bytes instanceof Uint8ClampedArray)||!bytes.length)throw Error('Invalid QR input');return attach(await request.scanQRCode(bytes))},
  follow(){ensure();if(!request.verifier)throw Error('No active verifier');return attach(request.verifier)},
  async cancel(){if(closed)return;closed=true;await request.cancel()}
 });
}
