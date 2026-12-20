import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';

test('valid EPC with technical whitespace exports automatically, source preserved, QR decoded',async({page})=>{
 test.setTimeout(120000);
 const raw=['BCD','002','1','SCT ','','Verein Alpha','DE89370400440532013000',' ',' ',' ','WERBECODE-100'].join('\n');
 const headers=['PLZ','GiroCode'];
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([headers,['67000',raw]]),'Mailing');
 await page.goto('/');
 await page.locator('.am-welcome input[type=file]').setInputFiles({
   name:'epc-technisch.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
   buffer:Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'}))
 });
 await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
 await page.getByRole('button',{name:'+ Weiteres Kriterium'}).click();
 await page.getByLabel('Sortierfeld 1').selectOption('PLZ');
 await page.getByRole('button',{name:'Überweisungsträger & GiroCode'}).click();
 await page.getByLabel('GiroCode-Erzeugung').selectOption('existing');
 await page.locator('label.payment-field').filter({hasText:'GiroCode-Quellspalte'}).locator('select').selectOption('GiroCode');
 await expect(page.getByText(/Technische EPC-Bereinigungen: 1/i)).toBeVisible();
 await expect(page.locator('.am-compact-payment .payment-fields')).toHaveCount(0);
 await expect(page.locator('.am-compact-payment .am-epc-status')).toContainText('1 GiroCodes geprüft');
 await expect(page.getByText(/Ich bestätige die vorgeschlagene Bereinigung/)).toHaveCount(0);
 await page.getByRole('button',{name:'Schritt 5: Export'}).click();
 await expect(page.getByText('Export freigegeben')).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/Produktionspaket.*herunterladen/}).click()]);
 const zip=await JSZip.loadAsync(await readFile(await download.path()));
 const audit=JSON.parse(await zip.file('EPC_Korrekturen_Vorher_Nachher.json')!.async('string'));
 expect(audit.originalUnchanged).toBe(true);
 expect(audit.count).toBe(4);
 const txt=new TextDecoder('utf-16le').decode(await zip.file('Variablen.txt')!.async('uint8array')).replace(/^\uFEFF/,'').split('\r\n').map(x=>x.split('\t'));
 const qr=txt[1][txt[0].indexOf('@GiroCode')];
 const png=Buffer.from(await zip.file(qr)!.async('uint8array'));
 const decoded=await page.evaluate(async b64=>{
   const {decodeGiroCodePng}=await import('/src/girocodeReadback.ts');
   return decodeGiroCodePng(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)));
 },png.toString('base64'));
 expect(decoded?.split('\n')[3]).toBe('SCT');
 expect(decoded?.split('\n')[10]).toBe('WERBECODE-100');
 expect(decoded?.split('\n').slice(7,10)).toEqual(['','','']);
});
