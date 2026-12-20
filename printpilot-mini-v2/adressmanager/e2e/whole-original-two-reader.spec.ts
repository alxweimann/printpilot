import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';

test('both readers compare all original fields, including blank fields and EPC, before export',async({page})=>{
  const epc=['BCD','002','1','SCT','','Empfaenger','DE89370400440532013000','','','','REF-111'].join('\n');
  const headers=['Land','PLZ','Name','GeburtsdatumGruendung','GiroCode','LeeresFeld'];
  const values=[
    ['DE','67000','Anna','2/12/67',epc,''],
    ['DE','67001','Berta','',epc,'']
  ];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([headers,...values]),'Mailing');
  const bytes=Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'}));
  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({
    name:'complete-cross-read.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:bytes
  });
  await page.getByRole('button',{name:'Schritt 5: Export'}).click();
  await expect(page.locator('.audit-compact-row').filter({hasText:'Originaldatei mit beiden Lesern vollständig verglichen'})).toContainText('Bestanden');
  await expect(page.getByText('Export freigegeben')).toBeVisible();

  const comparisons=await page.evaluate(async data=>{
    const {auditWholeOriginalImport}=await import('/src/independentSourceAudit.ts');
    const raw=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const headers=['Land','PLZ','Name','GeburtsdatumGruendung','GiroCode','LeeresFeld'];
    const epc=['BCD','002','1','SCT','','Empfaenger','DE89370400440532013000','','','','REF-111'].join('\n');
    const rows=[
      {id:'R000001',sourceRow:2,cells:{Land:'DE',PLZ:'67000',Name:'Anna',GeburtsdatumGruendung:'2/12/67',GiroCode:epc,LeeresFeld:''}},
      {id:'R000002',sourceRow:3,cells:{Land:'DE',PLZ:'67001',Name:'Berta',GeburtsdatumGruendung:'',GiroCode:epc,LeeresFeld:''}}
    ];
    const verify=(rows:any,fields=headers)=>auditWholeOriginalImport('complete-cross-read.xlsx',raw,fields,rows);
    const good=await verify(rows);
    const wrongGiro=await verify([{...rows[0],cells:{...rows[0].cells,GiroCode:epc.replace('REF-111','REF-999')}},rows[1]]);
    const missingBlank=await verify([{...rows[0],cells:{...rows[0].cells,LeeresFeld:'X'}},rows[1]]);
    const missingRow=await verify([rows[0]]);
    const swapped=[{...rows[1],id:'R000001'},{...rows[0],id:'R000002'}];
    const reordered=await verify(swapped);
    const moved=[{...rows[0],sourceRow:3},{...rows[1],sourceRow:2}];
    const rowSwap=await verify(moved);
    const changedDate=await verify([{...rows[0],cells:{...rows[0].cells,GeburtsdatumGruendung:'2/13/67'}},rows[1]]);
    const missingColumn=await verify(rows,headers.filter(h=>h!=='LeeresFeld'));
    return {good,wrongGiro,missingBlank,missingRow,reordered,rowSwap,changedDate,missingColumn};
  },bytes.toString('base64'));
  expect(comparisons.good.passed,comparisons.good.reason).toBe(true);
  expect(comparisons.good.recordCount).toBe(2);
  expect(comparisons.good.fieldCount).toBe(12);
  for(const check of ['wrongGiro','missingBlank','missingRow','reordered','rowSwap','changedDate','missingColumn'] as const)
    expect(comparisons[check].passed,check).toBe(false);
});
