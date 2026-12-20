import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';

test('operator selects custom house number column and chooses standard vs odd/even', async ({page}) => {
  test.setTimeout(120000);
  const headers=['PLZ','Ort','Straßenbezeichnung Kunde','Nummer Kunde','Name'];
  const dataset=[['67000','Ludwigshafen','Altheimer Str.','1','Anna'],['67000','Ludwigshafen','Altheimer Str.','3','Ben'],['67000','Ludwigshafen','Altheimer Str.','4','Cara'],['67000','Ludwigshafen','Altheimer Str.','5','David'],['67000','Ludwigshafen','Altheimer Str.','2','Eva']];
  const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([headers,...dataset]),'Empfaenger');
  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({name:'custom.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'}))});
  await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
  await expect(page.getByLabel('Sortierfeld 1')).toHaveValue('PLZ');
  // Default postal sort is preselected; the operator adds custom fields.
  const add=page.getByRole('button',{name:'+ Weiteres Kriterium'});
  for(let i=0;i<4;i++) await add.click();
  await page.getByLabel('Sortierfeld 4').selectOption('__parity');
  await page.getByLabel('Sortierfeld 5').selectOption('Nummer Kunde'); // replace unused Name with separate number
  await page.getByText('Erweiterte Hausnummernzuordnung').click();
  await page.getByLabel('Paritäts-Hausnummernspalte').selectOption('Nummer Kunde');
  await expect(page.getByTestId('manual-sort-effective')).toContainText(/PLZ\s+→\s+Ort\s+→\s+Straßenbezeichnung Kunde\s+→\s+Hausnummern: ungerade \/ gerade \(manuell\)\s+→\s+Nummer Kunde/);
  const download=async()=>{
    await page.getByRole('button',{name:'Schritt 5: Export'}).click();
    await page.getByRole('checkbox',{name:/Dieses Mailing benötigt keine GiroCodes/}).check();
    await expect(page.getByText('Export freigegeben'), (await page.locator('.am-export-panel').innerText()).slice(0,5000)).toBeVisible();
    const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/Produktionspaket.*herunterladen/}).click()]);
    const zip=await JSZip.loadAsync(await readFile(await file.path()));
    const raw=await zip.file('Variablen.txt')!.async('uint8array');
    return new TextDecoder('utf-16le').decode(raw).replace(/^\uFEFF/,'').split('\r\n').map(v=>v.split('\t'));
  };
  const odd=await download();
  expect(odd.slice(1).map(v=>v[4])).toEqual(['1','3','5','2','4']);
  expect(odd.slice(1).map(v=>v[5])).toEqual(['Anna','Ben','David','Eva','Cara']);
  await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
  await page.getByRole('button',{name:'Sortierkriterium 4 entfernen'}).click();
  await expect(page.getByTestId('manual-sort-effective')).toContainText(/PLZ\s+→\s+Ort\s+→\s+Straßenbezeichnung Kunde\s+→\s+Nummer Kunde/);
  const standard=await download();
  expect(standard.slice(1).map(v=>v[4])).toEqual(['1','2','3','4','5']);
});
