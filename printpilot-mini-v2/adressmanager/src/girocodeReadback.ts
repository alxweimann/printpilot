import jsQR from 'jsqr';

/**
 * Decode the actual rendered PNG bytes independently of the QR encoder and
 * compare the recovered text byte-for-byte (not trimmed/normalized) with the
 * explicitly approved EPC payload. Transparent PNGs are composited on white.
 */
export async function decodeGiroCodePng(pngBytes: Uint8Array): Promise<string | null> {
  if (pngBytes.length < 24 || ![137,80,78,71,13,10,26,10].every((n,i)=>pngBytes[i]===n)) {
    throw new Error('Keine gültige PNG-Datei.');
  }
  const url = URL.createObjectURL(new Blob([new Uint8Array(pngBytes)], { type: 'image/png' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve,reject)=>{
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('PNG lässt sich nicht als Bild öffnen.'));
      image.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth !== image.naturalHeight) {
      throw new Error('GiroCode-PNG hat ungültige Bildabmessungen.');
    }
    const canvas = document.createElement('canvas');
    // 400 px keeps all QR modules sufficiently large, including EPC version 13.
    canvas.width = 400;
    canvas.height = 400;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Kein Canvas-Kontext für QR-Rückleseprüfung verfügbar.');
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0,0,400,400);
    ctx.drawImage(image,0,0,400,400);
    const pixels = ctx.getImageData(0,0,400,400);
    const result = jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
    return result?.data ?? null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function assertGiroCodePng(
  pngBytes: Uint8Array,
  expectedPayload: string,
  rowId: string,
  decode: (bytes:Uint8Array)=>Promise<string|null> = decodeGiroCodePng
): Promise<void> {
  const decoded = await decode(pngBytes);
  if (decoded === null) throw new Error('GiroCode-Rückleseprüfung: PNG bei ' + rowId + ' ist nicht lesbar.');
  if (decoded !== expectedPayload) throw new Error('GiroCode-Rückleseprüfung: Inhalt stimmt bei ' + rowId + ' nicht mit dem freigegebenen EPC-Datensatz überein.');
}
