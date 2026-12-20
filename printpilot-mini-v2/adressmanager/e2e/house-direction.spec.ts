import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';
test('manual house-number sorting honours numeric ascending/descending, odds/even and full street addresses',async({page})=>{
 test.setTimeout(120000);
 const headers=['PlzOrt','Strasse','HsNr','Name'];
 const values=['2','10','3','20','11','4'];
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([headers,...values.map(n=>['68259 Mannheim','Adelsheimer Straße '+n,n,'Kunde'+n])]),'Mailing');
 await page.goto('/');
 await page.locator('.am-welcome input[type=file]').setInputFiles({name:'sort.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'}))});
 await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
 // The standard profile preselects Strasse followed by HsNr.
 await expect(page.getByLabel('Sortierfeld 1')).toHaveValue('Strasse');
 await expect(page.getByLabel('Sortierfeld 2')).toHaveValue('HsNr');
 const preview=page.getByTestId('manual-sort-preview');
 const numbers=async()=> (await preview.locator('li').allTextContents()).map(s=>s.match(/Adelsheimer Straße (\d+)/)?.[1]);
 await expect.poll(numbers).toEqual(['2','3','4','10','11','20']);
 await page.getByLabel('Sortierrichtung 2').selectOption('desc');
 await expect.poll(numbers).toEqual(['20','11','10','4','3','2']);
 await page.getByLabel('Hausnummern-Sortierart').selectOption('odd_even');
 await expect.poll(numbers).toEqual(['11','3','20','10','4','2']);
 await page.getByLabel('Sortierrichtung 2').selectOption('asc');
 await expect.poll(numbers).toEqual(['3','11','2','4','10','20']);
 await page.getByRole('button',{name:'Schritt 5: Export'}).click();
    await page.getByRole('checkbox',{name:/Dieses Mailing benötigt keine GiroCodes/}).check();
 await expect(page.getByText('Export freigegeben')).toBeVisible();
});
