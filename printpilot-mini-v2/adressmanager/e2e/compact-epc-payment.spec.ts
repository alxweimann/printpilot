import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';

test('EPC mode stays compact and uses EPC as authoritative payment source',async({page})=>{
 const epc=['BCD','002','1','SCT','','Verein Alpha','DE89370400440532013000','','','','WERBECODE-100'].join('\n');
 const book=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([
   ['PLZ','GiroCode','IBAN','BIC','Empfänger'],
   ['67000',epc,'DE00000000000000000000','WRONGBIC','Falscher Empfänger']
 ]),'Kunden');
 await page.goto('/');
 await page.locator('.am-welcome input[type=file]').setInputFiles({
   name:'epc-source-authority.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
   buffer:Buffer.from(XLSX.write(book,{bookType:'xlsx',type:'buffer'}))
 });
 await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
 await page.getByRole('button',{name:'+ Weiteres Kriterium'}).click();
 await page.getByLabel('Sortierfeld 1').selectOption('PLZ');
 await page.getByRole('button',{name:'Überweisungsträger & GiroCode'}).click();
 await expect(page.getByLabel('GiroCode-Erzeugung')).toHaveValue('existing');
 await expect(page.getByLabel('GiroCode-Quellspalte')).toHaveValue('GiroCode');
 await expect(page.locator('.am-compact-payment .payment-fields')).toHaveCount(0);
 await expect(page.locator('.am-compact-payment .am-epc-status')).toContainText('1 GiroCodes geprüft');
 await expect(page.locator('.am-payment-key-values')).toContainText('DE89370400440532013000');
 await expect(page.locator('.am-payment-key-values')).not.toContainText('Falscher Empfänger');
 await page.getByRole('button',{name:'Details anzeigen'}).click();
 await expect(page.getByLabel('Vollständige Zahlungsdaten')).toBeVisible();
 await page.getByRole('button',{name:'Schritt 5: Export'}).click();
 await expect(page.getByText('Export freigegeben')).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/Produktionspaket.*herunterladen/}).click()]);
 const zip=await JSZip.loadAsync(await readFile(await download.path()));
 const payment=zip.file('Ueberweisungstraeger_InDesign.txt');
 expect(payment).not.toBeNull();
 const grid=new TextDecoder('utf-16le').decode(await payment!.async('uint8array')).replace(/^\uFEFF/,'').split('\r\n').map(x=>x.split('\t'));
 const col=(key:string)=>grid[1][grid[0].indexOf(key)];
 expect(col('Empfaenger')).toBe('Verein Alpha');
 expect(col('IBAN')).toBe('DE89370400440532013000');
 expect(col('BIC')).toBe('');
 expect(col('Verwendungszweck')).toBe('WERBECODE-100');
});
