import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';

test('desktop uses available width and shows sortable workspace beside preview',async({page})=>{
  await page.setViewportSize({width:1600,height:980});
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([
    ['Land','PLZ','Straße','Hausnummer','Name'],
    ['DE','68259','Adelsheimer Straße 4','4','Anna'],
    ['DE','68259','Adelsheimer Straße 20A','20','Berta']
  ]),'Adressen');
  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({
    name:'desktop-test.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:Buffer.from(XLSX.write(book,{bookType:'xlsx',type:'buffer'}))
  });
  await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
  await expect(page.locator('.am-desktop-primary')).toBeVisible();
  await expect(page.locator('.am-desktop-sidebar')).toBeVisible();
  const geo=await page.evaluate(()=>{
    const rect=(selector:string)=>document.querySelector(selector)!.getBoundingClientRect();
    const outer=rect('.am-app'),main=rect('.am-desktop-primary'),preview=rect('.am-desktop-sidebar');
    return {appWidth:outer.width,primaryWidth:main.width,primaryRight:main.right,previewLeft:preview.left,previewWidth:preview.width,documentWidth:document.documentElement.scrollWidth,viewport:innerWidth};
  });
  expect(geo.appWidth).toBeGreaterThan(1300);
  expect(geo.primaryWidth).toBeGreaterThan(660);
  expect(geo.previewWidth).toBeGreaterThan(290);
  expect(geo.primaryRight).toBeLessThan(geo.previewLeft);
  expect(geo.documentWidth).toBeLessThanOrEqual(geo.viewport);
  await expect(page.getByLabel('Sortierfeld 4')).toHaveValue('Hausnummer');
});

test('mobile keeps settings and preview in single column without horizontal overflow',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Land','PLZ','Straße','Hausnummer'],['DE','68259','Beispielstraße','4']]),'Daten');
  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({
    name:'mobile-test.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:Buffer.from(XLSX.write(book,{bookType:'xlsx',type:'buffer'}))
  });
  await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
  const geo=await page.evaluate(()=>{
    const first=document.querySelector('.am-desktop-primary')!.getBoundingClientRect();
    const second=document.querySelector('.am-desktop-sidebar')!.getBoundingClientRect();
    return {firstBottom:first.bottom,secondTop:second.top,width:document.documentElement.scrollWidth,viewport:innerWidth};
  });
  expect(geo.secondTop).toBeGreaterThanOrEqual(geo.firstBottom-1);
  expect(geo.width).toBeLessThanOrEqual(geo.viewport);
});
