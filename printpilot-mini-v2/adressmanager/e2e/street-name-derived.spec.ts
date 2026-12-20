import {test, expect} from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';
const input=[
['Adelsheimer Straße 4','4','Anna'],['Adelsheimer Straße 4','4','Berta'],
['Adelsheimer Straße 5','5','Clara'],['Adelsheimer Straße 11','11','Dora'],
['Adelsheimer Straße 15','15','Elsa'],['Adelsheimer Straße 18','18','Frieda'],
['Adelsheimer Straße 20','20','Gabi'],['Adelsheimer Straße 20A','20','Hanna'],
['Adelsheimer Straße 21','21','Ilse'],['Adelsheimer Straße 22','22','Julia'],
['Adelsheimer Straße 25','25','Karin'],['Adelsheimer Straße 28','28','Lena']
];
test('manual street-name grouping corrects the photographed 12-row mailing and keeps all fields',async({page})=>{
 test.setTimeout(120000);
 const headers=['PlzOrt','Strasse','HsNr','Briefanrede','Zahlungsreferenz'];
 const data=input.map(([street,house,name],i)=>['68259 Mannheim',street,house,'Hallo '+name,'REF-'+i]);
 const book=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([headers,...data]),'Mailing');
 await page.goto('/');
 await page.locator('.am-welcome input[type=file]').setInputFiles({name:'adelsheimer.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(XLSX.write(book,{bookType:'xlsx',type:'buffer'}))});
 await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
 const add=page.getByRole('button',{name:'+ Weiteres Kriterium'});
 // Standard import preselects Strasse and HsNr; replace those with the
 // explicit PlzOrt / derived-street priorities required for this job.
 await page.getByLabel('Sortierfeld 1').selectOption('PlzOrt');
 await page.getByLabel('Sortierfeld 2').selectOption('__street_name');
 await add.click();
 await page.getByLabel('Sortierfeld 3').selectOption('__parity');
 await add.click();
 await page.getByLabel('Sortierfeld 4').selectOption('HsNr');
 await page.getByText('Erweiterte Hausnummernzuordnung').click();
 await page.getByLabel('Straßenspalte für Sortierschlüssel').selectOption('Strasse');
 await page.getByLabel('Paritäts-Hausnummernspalte').selectOption('HsNr');
 await expect(page.getByTestId('manual-sort-effective')).toContainText('Straßenname ohne Hausnummer (manuell)');
 await expect(page.getByTestId('manual-sort-preview')).toContainText('Adelsheimer Straße');
 await page.getByRole('button',{name:'Schritt 5: Export'}).click();
    await page.getByRole('checkbox',{name:/Dieses Mailing benötigt keine GiroCodes/}).check();
 await expect(page.getByText('Export freigegeben'), (await page.locator('.am-export-panel').innerText()).slice(0,5000)).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/Produktionspaket.*herunterladen/}).click()]);
 const zip=await JSZip.loadAsync(await readFile(await download.path()));
 const txt=new TextDecoder('utf-16le').decode(await zip.file('Variablen.txt')!.async('uint8array')).replace(/^\uFEFF/,'');
 const grid=txt.split('\r\n').map(line=>line.split('\t'));
 const rows=grid.slice(1);
 expect(rows.map(r=>r[3])).toEqual(['5','11','15','21','25','4','4','18','20','20','22','28']);
 expect(rows.map(r=>r[2])).toEqual(['Adelsheimer Straße 5','Adelsheimer Straße 11','Adelsheimer Straße 15','Adelsheimer Straße 21','Adelsheimer Straße 25','Adelsheimer Straße 4','Adelsheimer Straße 4','Adelsheimer Straße 18','Adelsheimer Straße 20','Adelsheimer Straße 20A','Adelsheimer Straße 22','Adelsheimer Straße 28']);
 for(const row of rows){
  const original=data.find(d=>d[4]===row[5]);
  expect(original).toBeTruthy();
  expect(row.slice(1,6)).toEqual(original);
 }
});
