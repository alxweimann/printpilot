import {test, expect} from '@playwright/test';
import * as XLSX from 'xlsx';

for(const viewport of [{width:390,height:844},{width:1600,height:980}]) {
 test('PrintPilot dark design preserves workflow at '+viewport.width, async ({page})=>{
  await page.setViewportSize(viewport);
  await page.goto('/');
  await expect(page.locator('body')).toHaveCSS('background-color','rgb(20, 26, 37)');
  await expect(page.locator('.am-welcome')).toHaveCSS('background-color','rgb(30, 40, 55)');
  await expect(page.locator('.am-cta')).toHaveCSS('color','rgb(24, 42, 59)');
  await expect(page.locator('.am-cta')).toHaveCSS('background-color','rgb(169, 197, 224)');
  const dimensions=()=>page.evaluate(()=>({viewport:innerWidth,content:document.documentElement.scrollWidth}));
  let dim=await dimensions();
  expect(dim.content).toBeLessThanOrEqual(dim.viewport);
  const workbook=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([['Land','PLZ','Straße','Hausnummer','Name'],['DE','68259','Musterstraße','4','Anna'],['DE','68259','Musterstraße','2','Ben']]),'Test');
  await page.locator('.am-welcome input[type=file]').setInputFiles({name:'design-test.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(XLSX.write(workbook,{bookType:'xlsx',type:'buffer'}))});
  await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
  await expect(page.getByLabel('Sortierfeld 4')).toHaveValue('Hausnummer');
  await expect(page.getByLabel('Sortierfeld 4')).toHaveCSS('background-color','rgb(41, 54, 74)');
  await expect(page.getByLabel('Sortierfeld 4')).toHaveCSS('color','rgb(231, 237, 247)');
  dim=await dimensions();
  expect(dim.content).toBeLessThanOrEqual(dim.viewport);
  await page.getByRole('button',{name:'Schritt 5: Export'}).click();
  await expect(page.locator('.live-status.blocked')).toContainText('Export gesperrt');
 });
}
