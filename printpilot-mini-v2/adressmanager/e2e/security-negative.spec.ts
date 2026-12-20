import { test, expect } from '@playwright/test';

test.describe('Security and damaged-file hardening', () => {
  test('wrong password must not decrypt or expose data', async ({page}) => {
    await page.goto('/');
    const result = await page.evaluate(async () => {
      const {encryptArchive,decryptArchive} = await import('/src/archiveCrypto.ts');
      const original = new TextEncoder().encode('PRIVATE-RECIPIENT-REF-123');
      const archive = await encryptArchive(original,'Correct-Password-2026!');
      let error = '';
      try { await decryptArchive(archive,'Incorrect-Password-2026!'); }
      catch (e) { error = (e as Error).message; }
      return {error,marker:new TextDecoder().decode(archive).includes('PRIVATE-RECIPIENT-REF-123')};
    });
    expect(result.error).toBe('Passwort falsch oder verschlüsseltes Archiv beschädigt.');
    expect(result.marker).toBe(false);
  });

  test('modified encrypted payload must fail authentication', async ({page}) => {
    await page.goto('/');
    const result = await page.evaluate(async () => {
      const {encryptArchive,decryptArchive} = await import('/src/archiveCrypto.ts');
      const archive = await encryptArchive(new TextEncoder().encode('private record'),'Correct-Password-2026!');
      archive[archive.length-1] ^= 1;
      try { await decryptArchive(archive,'Correct-Password-2026!'); return 'UNEXPECTED_SUCCESS'; }
      catch (e) { return (e as Error).message; }
    });
    expect(result).toBe('Passwort falsch oder verschlüsseltes Archiv beschädigt.');
  });

  test('invalid magic and truncated archive are rejected', async ({page}) => {
    await page.goto('/');
    const results = await page.evaluate(async () => {
      const {encryptArchive,decryptArchive} = await import('/src/archiveCrypto.ts');
      const valid = await encryptArchive(new TextEncoder().encode('private record'),'Correct-Password-2026!');
      const invalid = valid.slice(); invalid[0] ^= 1;
      const messages:string[]=[];
      for(const archive of [invalid,valid.slice(0,30),new Uint8Array(0)]) {
        try { await decryptArchive(archive,'Correct-Password-2026!'); messages.push('UNEXPECTED_SUCCESS'); }
        catch (e) { messages.push((e as Error).message); }
      }
      return messages;
    });
    expect(results).toEqual(Array(3).fill('Kein gültiges AdressManager-Archiv.'));
  });

  test('empty payload and short passwords are refused', async ({page}) => {
    await page.goto('/');
    const messages = await page.evaluate(async () => {
      const {encryptArchive} = await import('/src/archiveCrypto.ts');
      const errors:string[]=[];
      for(const [payload,password] of [[new Uint8Array(0),'Correct-Password-2026!'],[new Uint8Array([1]),'short']] as const){
        try { await encryptArchive(payload,password); errors.push('UNEXPECTED_SUCCESS'); }
        catch (e) { errors.push((e as Error).message); }
      }
      return errors;
    });
    expect(messages).toEqual(['Leeres ZIP kann nicht verschlüsselt werden.','Passwort muss mindestens 12 Zeichen enthalten.']);
  });

  test('valid encrypted archive still decrypts byte-for-byte', async ({page}) => {
    await page.goto('/');
    const result = await page.evaluate(async () => {
      const {encryptArchive,decryptArchive} = await import('/src/archiveCrypto.ts');
      const input = new Uint8Array(8192);
      crypto.getRandomValues(input);
      const encrypted = await encryptArchive(input,'Correct-Password-2026!');
      const restored = await decryptArchive(encrypted,'Correct-Password-2026!');
      return {same:input.length===restored.length && input.every((v,i)=>v===restored[i]),different:!encrypted.every((v,i)=>v===input[i])};
    });
    expect(result).toEqual({same:true,different:true});
  });
});
