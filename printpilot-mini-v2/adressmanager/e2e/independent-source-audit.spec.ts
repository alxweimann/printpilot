import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';

test('independent reader detects one changed source field, excluded EPC and exported value', async ({page}) => {
  const epc=['BCD','002','1','SCT','','Verein Beispiel','DE89370400440532013000','','','','WERBECODE'].join('\n');
  const sheet=[['PLZ','Name','GiroCode'],['67000','Anna',epc],['67001','Berta',epc]];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(sheet),'Daten');
  const b64=Buffer.from(XLSX.write(wb,{type:'buffer',bookType:'xlsx'})).toString('base64');
  await page.goto('/');
  const result=await page.evaluate(async encoded=>{
    const {auditIndependentSource}=await import('/src/independentSourceAudit.ts');
    const original=Uint8Array.from(atob(encoded),x=>x.charCodeAt(0));
    const rows=[
      {id:'R000001',sourceRow:2,cells:{PLZ:'67000',Name:'Anna',GiroCode:'BCD\n002\n1\nSCT\n\nVerein Beispiel\nDE89370400440532013000\n\n\n\nWERBECODE'}},
      {id:'R000002',sourceRow:3,cells:{PLZ:'67001',Name:'Berta',GiroCode:'BCD\n002\n1\nSCT\n\nVerein Beispiel\nDE89370400440532013000\n\n\n\nWERBECODE'}}
    ];
    const encode=(s:string)=>{
      const b=new Uint8Array(s.length*2);
      for(let i=0;i<s.length;i++){const n=s.charCodeAt(i);b[i*2]=n&255;b[i*2+1]=n>>8;}return b;
    };
    const txt=encode('\uFEFFAM_Datensatz_ID\tPLZ\tName\r\nR000001\t67000\tAnna\r\nR000002\t67001\tBerta');
    const check=async (rr:typeof rows,bytes=txt, excluded=['GiroCode'])=>auditIndependentSource('kundendaten.xlsx',original,['PLZ','Name','GiroCode'],rr,bytes,[],excluded);
    const good=await check(rows);
    const changedName=await check([{...rows[0],cells:{...rows[0].cells,Name:'Else'}},rows[1]]);
    const changedEpc=await check([{...rows[0],cells:{...rows[0].cells,GiroCode:rows[0].cells.GiroCode+'X'}},rows[1]]);
    const swapped=await check([{...rows[0],sourceRow:3},rows[1]]);
    const changedOutput=await check(rows,encode('\uFEFFAM_Datensatz_ID\tPLZ\tName\r\nR000001\t67000\tElse\r\nR000002\t67001\tBerta'));
    const omittedWithoutException=await check(rows,txt,[]);
    const oldXls=await auditIndependentSource('kundendaten.xls',original,['PLZ','Name','GiroCode'],rows,txt,[],['GiroCode']);
    return {good,changedName,changedEpc,swapped,changedOutput,omittedWithoutException,oldXls};
  },b64);
  expect(result.good.passed,JSON.stringify(result.good)).toBe(true);
  for(const key of ['changedName','changedEpc','swapped','changedOutput','omittedWithoutException','oldXls'] as const){
    expect(result[key].passed,key+': '+JSON.stringify(result[key])).toBe(false);
  }
});
