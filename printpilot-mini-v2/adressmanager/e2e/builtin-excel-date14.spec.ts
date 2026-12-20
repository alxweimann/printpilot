import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';

test('builtin Excel date format 14 is verified against original row and export without rewriting date',async({page})=>{
  const wb=XLSX.utils.book_new();
  const sheet=XLSX.utils.aoa_to_sheet([
    ['Land','PLZ','GeburtsdatumGruendung','Name'],
    ['DE','68259',24515,'Testperson A'],
    ['DE','68259',12933,'Testperson B']
  ]);
  sheet['C2'].z='m/d/yy';
  sheet['C3'].z='m/d/yy';
  XLSX.utils.book_append_sheet(wb,sheet,'Adressen');
  const zip=await JSZip.loadAsync(Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'})));
  const stylesFile=zip.file('xl/styles.xml');
  const sheetFile=zip.file('xl/worksheets/sheet1.xml');
  if(!stylesFile || !sheetFile)throw new Error('missing XLSX parts');
  let styles=await stylesFile.async('string');
  const xfs=styles.match(/<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/);
  if(!xfs)throw new Error('missing cellXfs');
  const index=Number(xfs[1]);
  styles=styles.replace(xfs[0],'<cellXfs count="'+(index+1)+'">'+xfs[2]+'<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>');
  zip.file('xl/styles.xml',styles);
  let xml=await sheetFile.async('string');
  for(const ref of ['C2','C3'])xml=xml.replace(new RegExp('(<c r="'+ref+'"[^>]*?)>'),(_match,attributes)=>attributes.replace(/ s="\d+"/g,'')+' s="'+index+'">');
  zip.file('xl/worksheets/sheet1.xml',xml);
  const file=Buffer.from(await zip.generateAsync({type:'uint8array'}));
  const imported=XLSX.utils.sheet_to_json<string[]>(XLSX.read(file,{type:'buffer'}).Sheets.Adressen,{header:1,raw:false,defval:''});
  const actualDates=[imported[1][2],imported[2][2]];
  expect(actualDates[0]).toMatch(/^(2\/12\/67|24515)$/);
  expect(actualDates[1]).toMatch(/^(5\/29\/35|12933)$/);
  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({
    name:'builtin-date14.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:file
  });
  await page.getByRole('button',{name:'Schritt 5: Export'}).click();
  await page.getByRole('checkbox',{name:/Dieses Mailing benötigt keine GiroCodes/}).check();
  await expect(page.getByText('Export freigegeben')).toBeVisible();
  await expect(page.locator('.audit-compact-row').filter({hasText:'Unabhängige Excel-Rücklesung'})).toContainText('Bestanden');
  const report=await page.evaluate(async({base64,values})=>{
    const {auditIndependentSource}=await import('/src/independentSourceAudit.ts');
    const fileBytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const headers=['Land','PLZ','GeburtsdatumGruendung','Name'];
    const rows=[
      {id:'R000001',sourceRow:2,cells:{Land:'DE',PLZ:'68259',GeburtsdatumGruendung:values[0],Name:'Testperson A'}},
      {id:'R000002',sourceRow:3,cells:{Land:'DE',PLZ:'68259',GeburtsdatumGruendung:values[1],Name:'Testperson B'}}
    ];
    const utf16=(s:string)=>new Uint8Array(Array.from(s).flatMap(c=>[c.charCodeAt(0)&255,c.charCodeAt(0)>>8]));
    const txt='\uFEFFAM_Datensatz_ID\t'+headers.join('\t')+'\r\n'+
      'R000001\tDE\t68259\t'+values[0]+'\tTestperson A\r\n'+
      'R000002\tDE\t68259\t'+values[1]+'\tTestperson B';
    const pass=await auditIndependentSource('builtin-date14.xlsx',fileBytes,headers,rows,utf16(txt));
    const forged=rows.map((row,i)=>i===0?{...row,cells:{...row.cells,GeburtsdatumGruendung:'24516'}}:row);
    const fail=await auditIndependentSource('builtin-date14.xlsx',fileBytes,headers,forged,utf16(txt));
    return {pass,fail};
  },{base64:file.toString('base64'),values:actualDates});
  expect(report.pass.passed,report.pass.reason).toBe(true);
  expect(report.fail.passed).toBe(false);
});
