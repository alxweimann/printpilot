import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';

test('comfort sorting: restore standard priorities without changing source data', async ({page}) => {
  const headers=['Land','PLZ','Straße','Hausnummer','Name'];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([
    headers,['DE','67000','Beispielstraße','3','Anna'],['DE','67001','Beispielstraße','2','Ben']
  ]),'Adressen');
  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({
    name:'design-test.xlsx',
    mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'}))
  });
  await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
  await expect(page.getByLabel('Sortierfeld 1')).toHaveValue('Land');
  await expect(page.getByLabel('Sortierfeld 2')).toHaveValue('PLZ');
  await expect(page.getByLabel('Sortierfeld 3')).toHaveValue('Straße');
  await expect(page.getByLabel('Sortierfeld 4')).toHaveValue('Hausnummer');
  await page.getByLabel('Sortierfeld 1').selectOption('Name');
  await page.getByRole('button',{name:/Standard wiederherstellen/}).click();
  await expect(page.getByLabel('Sortierfeld 1')).toHaveValue('Land');
  await expect(page.getByLabel('Sortierfeld 4')).toHaveValue('Hausnummer');
  await expect(page.getByTestId('manual-sort-preview')).toContainText('DE');
  await page.getByRole('button',{name:'Schritt 5: Export'}).click();
  await expect(page.locator('.live-status.blocked')).toContainText('Export gesperrt');
  await expect(page.getByText('Dieses Mailing benötigt keine GiroCodes. Das Produktionspaket enthält keine QR-Bilder.')).toBeVisible();
});

test('mobile comfort: navigation remains visible with accessible buttons', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Schritt 1: Datei'})).toBeVisible();
  const back=page.getByRole('button',{name:'Zurück'});
  await expect(back).toBeVisible();
  await expect(back).toBeDisabled();
});
