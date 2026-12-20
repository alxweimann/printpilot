import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';

test('different XLSX headers: manually generate and read back every GiroCode PNG with its own reference',async({page})=>{
 test.setTimeout(120000);
 const head=['PLZ','Kundenname','Bankkonto','VerwendungszweckKunde','BetragEUR'];
 const data=[['67000','Verein Alpha','DE89370400440532013000','WERBECODE-ALPHA','12.50'],
             ['67001','Verein Beta','DE89370400440532013000','WERBECODE-BETA','19.75']];
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([head,...data]),'Adressen');
 await page.goto('/');
 await page.locator('.am-welcome input[type=file]').setInputFiles({name:'anderer-kunde.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'}))});
 await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
 await page.getByRole('button',{name:'+ Weiteres Kriterium'}).click();
 await page.getByLabel('Sortierfeld 1').selectOption('PLZ');
 await page.getByRole('button',{name:'Überweisungsträger & GiroCode'}).click();
 await page.getByLabel('GiroCode-Erzeugung').selectOption('generate');
 const choose=async(index:number,value:string)=>page.locator('.payment-content .payment-fields label.payment-field').nth(index).locator('select').selectOption(value);
 await choose(0,'Kundenname');
 await choose(1,'Bankkonto');
 await choose(3,'BetragEUR');
 await choose(4,'VerwendungszweckKunde');
 await page.getByRole('button',{name:'Schritt 5: Export'}).click();
 await expect(page.getByText('Export freigegeben')).toBeVisible();
 await expect(page.getByLabel('GiroCode-Vorprüfung')).toContainText('Alle 2 GiroCodes');
 const [download]=await Promise.all([page.waitForEvent('download',{timeout:120000}),page.getByRole('button',{name:/Produktionspaket.*herunterladen/}).click()]);
 const zip=await JSZip.loadAsync(await readFile(await download.path()));
 const txt=new TextDecoder('utf-16le').decode(await zip.file('Variablen.txt')!.async('uint8array')).replace(/^\uFEFF/,'').split('\r\n').map(x=>x.split('\t'));
 const imageColumn=txt[0].indexOf('@GiroCode');
 expect(imageColumn).toBeGreaterThan(0);
 for(let i=1;i<txt.length;i++){
   const row=txt[i];
   const filepath=row[imageColumn];
   expect(filepath).toBe('QR/'+row[0]+'.png');
   expect(zip.file(filepath)).toBeTruthy();
   const png=Buffer.from(await zip.file(filepath)!.async('uint8array'));
   const expected=data.find(r=>r[0]===row[1]);
   expect(expected).toBeTruthy();
   const decoded=await page.evaluate(async raw=>{
     const {decodeGiroCodePng}=await import('/src/girocodeReadback.ts');
     return decodeGiroCodePng(Uint8Array.from(atob(raw),c=>c.charCodeAt(0)));
   },png.toString('base64'));
   expect(decoded?.split('\n')[10]).toBe(expected![3]);
   expect(decoded?.split('\n')[7]).toBe('EUR'+expected![4]);
 }
});
