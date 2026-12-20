import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';

test('every original field independently verifies exact text aliases regardless of column name or Excel string type',async({page})=>{
  const headers=['Name','Strasse','GiroCode','IBAN','PLZ','LeeresFeld'];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([
    headers,
    ['SHARED_TOKEN','INLINE_TOKEN','FORMULA_TOKEN','DE89370400440532013000','68259','']
  ]),'Kundendaten');
  // Book-SST creates an actual shared-string table, covering a third OOXML
  // representation in addition to inline strings and formula cached strings.
  const zip=await JSZip.loadAsync(Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer',bookSST:true})));
  const sharedFile=zip.file('xl/sharedStrings.xml');
  const sheetFile=zip.file('xl/worksheets/sheet1.xml');
  if(!sharedFile||!sheetFile)throw Error('Test workbook components missing');
  const rawName='Vorname\r\nNachname';
  const rawStreet='Musterstrasse\r\nZusatz';
  const rawEpc=['BCD','002','1','SCT','','Verein','DE89370400440532013000','','','','REFERENZ'].join('\r\n');
  let shared=await sharedFile.async('string');
  expect(shared).toContain('SHARED_TOKEN');
  shared=shared.replace('SHARED_TOKEN',rawName);
  zip.file('xl/sharedStrings.xml',shared);
  let sheet=await sheetFile.async('string');
  const escaped=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;');
  sheet=sheet.replace(/<c r="B2"[^>]*>[\s\S]*?<\/c>/,'<c r="B2" t="inlineStr"><is><t>'+escaped(rawStreet)+'</t></is></c>');
  sheet=sheet.replace(/<c r="C2"[^>]*>[\s\S]*?<\/c>/,'<c r="C2" t="str"><f>"BCD"&amp;CHAR(13)&amp;CHAR(10)</f><v>'+escaped(rawEpc)+'</v></c>');
  zip.file('xl/worksheets/sheet1.xml',sheet);
  const bytes=Buffer.from(await zip.generateAsync({type:'uint8array'}));
  const parsed=XLSX.utils.sheet_to_json<string[]>(XLSX.read(bytes,{type:'buffer'}).Sheets.Kundendaten,{header:1,raw:false,defval:''});
  const original=[parsed[1][0],parsed[1][1],parsed[1][2]];
  for(const [i,desired] of [rawName,rawStreet,rawEpc].entries()){
    expect([desired,desired.replaceAll('\r\n','\n')]).toContain(original[i]);
  }
  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({
    name:'all-columns-ooxml.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:bytes
  });
  await page.getByRole('button',{name:'Schritt 5: Export'}).click();
  await expect(page.locator('.audit-compact-row').filter({hasText:'Originaldatei mit beiden Lesern vollständig verglichen'})).toContainText('Bestanden');

  const reports=await page.evaluate(async({b64,rawName,rawStreet,rawEpc,original})=>{
    const {auditWholeOriginalImport}=await import('/src/independentSourceAudit.ts');
    const source=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    const fields=['Name','Strasse','GiroCode','IBAN','PLZ','LeeresFeld'];
    const standard={Name:original[0],Strasse:original[1],GiroCode:original[2],IBAN:'DE89370400440532013000',PLZ:'68259',LeeresFeld:''};
    const make=(cells:Record<string,string>)=>[{id:'R000001',sourceRow:2,cells}];
    const check=(cells:Record<string,string>)=>auditWholeOriginalImport('all-columns-ooxml.xlsx',source,fields,make(cells));
    const exact=await check({...standard,Name:rawName,Strasse:rawStreet,GiroCode:rawEpc});
    const normalized=await check({...standard,Name:rawName.replaceAll('\r\n','\n'),Strasse:rawStreet.replaceAll('\r\n','\n'),GiroCode:rawEpc.replaceAll('\r\n','\n')});
    const changedName=await check({...standard,Name:rawName.replace('Nachname','Fremdname')});
    const changedAddress=await check({...standard,Strasse:rawStreet.replace('Zusatz','Falscher Zusatz')});
    const changedEpc=await check({...standard,GiroCode:rawEpc.replace('REFERENZ','ANDERE')});
    const changedIban=await check({...standard,IBAN:'DE89370400440532013001'});
    const changedBlank=await check({...standard,LeeresFeld:'x'});
    const inventedLineEnding=await check({...standard,Name:rawName.replace('\r\n','\r')});
    const wrongRow=await auditWholeOriginalImport('all-columns-ooxml.xlsx',source,fields,[{id:'R000001',sourceRow:3,cells:standard}]);
    return {exact,normalized,changedName,changedAddress,changedEpc,changedIban,changedBlank,inventedLineEnding,wrongRow};
  },{b64:bytes.toString('base64'),rawName,rawStreet,rawEpc,original});
  expect(reports.exact.passed,reports.exact.reason).toBe(true);
  expect(reports.normalized.passed,reports.normalized.reason).toBe(true);
  for(const key of ['changedName','changedAddress','changedEpc','changedIban','changedBlank','inventedLineEnding','wrongRow'] as const)
    expect(reports[key].passed,key+' '+reports[key].reason).toBe(false);
});
