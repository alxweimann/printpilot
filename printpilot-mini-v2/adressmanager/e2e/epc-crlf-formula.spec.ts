import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';

test('two original readers accept only exact CRLF/LF from the same formula EPC cell',async({page})=>{
  const epcLines=['BCD','001','1','SCT ','MANSDE66XXX','Evangelische Kirche Mannheim','DE44670505050039003007',' ',' ',' ','Spende Petrus 538972-2872-33079'];
  const rawEpc=epcLines.join('\r\n');
  const normalized=epcLines.join('\n');
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([
    ['Land','PLZ','GiroCode','LeeresFeld'],
    ['DE','68259','placeholder','']
  ]),'Adressen');
  const zip=await JSZip.loadAsync(Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'})));
  const sheetFile=zip.file('xl/worksheets/sheet1.xml');
  if(!sheetFile)throw Error('Missing OOXML sheet');
  let sheet=await sheetFile.async('string');
  const escaped=rawEpc.replace(/&/g,'&amp;').replace(/</g,'&lt;');
  // Simulate the exact real-world OOXML structure: formula with cached t=str
  // and Windows CRLF in v. No customer data is committed to the repository.
  sheet=sheet.replace(/<c r="C2"[^>]*>[\s\S]*?<\/c>/,
    '<c r="C2" t="str"><f>"BCD"&amp;CHAR(13)&amp;CHAR(10)</f><v>'+escaped+'</v></c>');
  expect(sheet).toContain('<c r="C2" t="str">');
  zip.file('xl/worksheets/sheet1.xml',sheet);
  const bytes=Buffer.from(await zip.generateAsync({type:'uint8array'}));
  const parsed=XLSX.utils.sheet_to_json<string[]>(XLSX.read(bytes,{type:'buffer'}).Sheets.Adressen,{header:1,raw:false,defval:''});
  const actual=parsed[1][2];
  expect([rawEpc,normalized]).toContain(actual);

  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({
    name:'epc-formula-crlf.xlsx',
    mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:bytes
  });
  await page.getByRole('button',{name:'Schritt 5: Export'}).click();
  await expect(page.locator('.audit-compact-row').filter({hasText:'Originaldatei mit beiden Lesern vollständig verglichen'})).toContainText('Bestanden');

  const result=await page.evaluate(async({base64,rawEpc,normalized})=>{
    const {auditWholeOriginalImport,auditIndependentSource}=await import('/src/independentSourceAudit.ts');
    const original=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const fields=['Land','PLZ','GiroCode','LeeresFeld'];
    const row=(epc:string)=>({id:'R000001',sourceRow:2,cells:{Land:'DE',PLZ:'68259',GiroCode:epc,LeeresFeld:''}});
    const crlf=await auditWholeOriginalImport('epc-formula-crlf.xlsx',original,fields,[row(rawEpc)]);
    const lf=await auditWholeOriginalImport('epc-formula-crlf.xlsx',original,fields,[row(normalized)]);
    const wrong=await auditWholeOriginalImport('epc-formula-crlf.xlsx',original,fields,[row(rawEpc.replace('001','002'))]);
    const wrongNewline=await auditWholeOriginalImport('epc-formula-crlf.xlsx',original,fields,[row(rawEpc.replace('\r\n','\r'))]);
    const txt='\uFEFFAM_Datensatz_ID\tLand\tPLZ\tLeeresFeld\r\nR000001\tDE\t68259\t';
    const out=new Uint8Array(txt.length*2);
    for(let i=0;i<txt.length;i++){out[i*2]=txt.charCodeAt(i)&255;out[i*2+1]=txt.charCodeAt(i)>>8;}
    const output=await auditIndependentSource('epc-formula-crlf.xlsx',original,fields,[row(rawEpc)],out,[],['GiroCode']);
    return {crlf,lf,wrong,wrongNewline,output};
  },{base64:bytes.toString('base64'),rawEpc,normalized});
  expect(result.crlf.passed,result.crlf.reason).toBe(true);
  expect(result.lf.passed,result.lf.reason).toBe(true);
  expect(result.output.passed,result.output.reason).toBe(true);
  expect(result.wrong.passed).toBe(false);
  expect(result.wrongNewline.passed).toBe(false);
});
