/** Local-only encrypted ZIP container. No passwords or recipient values are persisted. */
const MAGIC = new TextEncoder().encode('AMENC001');
const ITERATIONS = 600000;
const HEADER_LENGTH = 8 + 16 + 12;
async function keyFromPassword(password: string, salt: Uint8Array): Promise<CryptoKey> {
  if (!password || password.length < 12) throw new Error('Passwort muss mindestens 12 Zeichen enthalten.');
  const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt: new Uint8Array(salt),iterations:ITERATIONS,hash:'SHA-256'},keyMaterial,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptArchive(zip: Uint8Array, password: string): Promise<Uint8Array> {
  if (!zip.length) throw new Error('Leeres ZIP kann nicht verschlüsselt werden.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFromPassword(password, salt);
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new Uint8Array(zip)));
  const result = new Uint8Array(HEADER_LENGTH + encrypted.length);
  result.set(MAGIC); result.set(salt,8); result.set(iv,24); result.set(encrypted,HEADER_LENGTH);
  return result;
}
export async function decryptArchive(archive: Uint8Array, password: string): Promise<Uint8Array> {
  if (archive.length < HEADER_LENGTH + 16 || !MAGIC.every((v,i) => archive[i] === v)) throw new Error('Kein gültiges AdressManager-Archiv.');
  const key = await keyFromPassword(password, archive.slice(8,24));
  try {
    return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:archive.slice(24,36)},key,archive.slice(HEADER_LENGTH)));
  } catch {
    throw new Error('Passwort falsch oder verschlüsseltes Archiv beschädigt.');
  }
}
