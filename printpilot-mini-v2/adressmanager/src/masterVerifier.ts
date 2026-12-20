const KEY = 'am-master-check-v1';
const enc = new TextEncoder();
export function savedCheck(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
async function hash(password: string, salt: Uint8Array): Promise<string> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new Uint8Array(salt),iterations:600000,hash:'SHA-256'},base,256));
  return Array.from(bits, x => x.toString(16).padStart(2,'0')).join('');
}
export async function registerPassword(password: string): Promise<void> {
  if (password.length < 12) throw new Error('Mindestens 12 Zeichen erforderlich.');
  if (savedCheck()) throw new Error('Hauptpasswort bereits eingerichtet.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const value = JSON.stringify({salt:Array.from(salt),check:await hash(password,salt)});
  try { localStorage.setItem(KEY,value); }
  catch { throw new Error('Lokale Speicherung nicht möglich.'); }
}
export async function verifyPassword(password: string): Promise<boolean> {
  const value = savedCheck();
  if (!value) return false;
  let record: {salt:number[];check:string};
  try { record = JSON.parse(value); } catch { throw new Error('Gespeicherte Passwortprüfung beschädigt.'); }
  if (!Array.isArray(record.salt) || record.salt.length !== 16 || typeof record.check !== 'string') throw new Error('Gespeicherte Passwortprüfung ungültig.');
  const candidate = await hash(password,new Uint8Array(record.salt));
  let diff = candidate.length ^ record.check.length;
  for (let i=0;i<candidate.length;i++) diff |= candidate.charCodeAt(i) ^ (record.check.charCodeAt(i) || 0);
  return diff === 0;
}
