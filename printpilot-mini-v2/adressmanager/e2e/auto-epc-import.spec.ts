import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { readFile } from 'node:fs/promises';

test('auto-detect all-valid multiline GiroCodes without false import warning and preserve source', async ({page}) => {
  const raw=['BCD','002','1','SCT ','','Verein Alpha','DE89370400440532013000',' ',' ',' ','WERBECODE-100'].join('\n');
  const headers=['PLZ','GiroCode'];
  const workbook=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([headers,['67000',raw],['67001',raw]]),'Mailing');
  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({
    name:'auto-epc.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:Buffer.from(XLSX.write(workbook,{bookType:'xlsx',type:'buffer'}))
  });
  await page.getByRole('button',{name:'Schritt 3: Prüfen'}).click();
  await expect(page.getByText('✓ Import und Datenformat geprüft')).toBeVisible();
  await expect(page.getByText('Ausgabe benötigt eine technische Klärung')).toHaveCount(0);
  await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
  await page.getByRole('button',{name:'Überweisungsträger & GiroCode'}).click();
  await expect(page.getByLabel('GiroCode-Erzeugung')).toHaveValue('existing');
  await expect(page.locator('label.payment-field').filter({hasText:'GiroCode-Quellspalte'}).locator('select')).toHaveValue('GiroCode');
  await page.getByRole('button',{name:'Schritt 5: Export'}).click();
  await expect(page.getByText('Export freigegeben')).toBeVisible();
  const [download]=await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:/Produktionspaket.*herunterladen/}).click()
  ]);
  const zip=await JSZip.loadAsync(await readFile(await download.path()));
  const rawRows=new TextDecoder('utf-16le').decode(await zip.file('Variablen.txt')!.async('uint8array')).replace(/^\uFEFF/,'').split('\r\n').map(x=>x.split('\t'));
  expect(rawRows.length).toBe(3);
  expect(rawRows[0]).not.toContain('GiroCode');
  expect(rawRows[0]).toContain('@GiroCode');
  const correction=JSON.parse(await zip.file('EPC_Korrekturen_Vorher_Nachher.json')!.async('string'));
  expect(correction.originalUnchanged).toBe(true);
});

test('mixed valid and invalid EPC values never auto-exclude source column',async ({page})=>{
  const raw=['BCD','002','1','SCT','','Verein Alpha','DE89370400440532013000','','','','WERBECODE-100'].join('\n');
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['PLZ','GiroCode'],['67000',raw],['67001','BCD\ninvalid']]),'Mailing');
  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({
    name:'invalid-epc.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:Buffer.from(XLSX.write(book,{bookType:'xlsx',type:'buffer'}))
  });
  await page.getByRole('button',{name:'Schritt 3: Prüfen'}).click();
  await expect(page.getByText('Ausgabe benötigt eine technische Klärung')).toBeVisible();
  await page.getByRole('button',{name:'Schritt 5: Export'}).click();
  await expect(page.getByRole('button',{name:/Produktionspaket.*herunterladen/})).toBeDisabled();
});
