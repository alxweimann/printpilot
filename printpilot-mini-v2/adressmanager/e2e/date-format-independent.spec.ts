import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';

test('independent source reader decodes formatted calendar dates without changing source values',async({page})=>{
  const wb=XLSX.utils.book_new();
  const ws=XLSX.utils.aoa_to_sheet([
    ['Land','PLZ','GeburtsdatumGruendung','Name'],
    ['DE','67000',new Date(Date.UTC(1980,1,3)),'Anna'],
    ['DE','67001',new Date(Date.UTC(2001,10,25)),'Berta']
  ],{cellDates:false});
  ws['C2'].z='dd.mm.yyyy';
  ws['C3'].z='dd.mm.yyyy';
  XLSX.utils.book_append_sheet(wb,ws,'Kunden');
  // Some XLSX writer builds omit custom cell.z styles. Insert the explicit
  // OOXML style so both readers receive a REAL formatted date cell.
  const zip=await JSZip.loadAsync(Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'})));
  const stylesFile=zip.file('xl/styles.xml');
  const sheetFile=zip.file('xl/worksheets/sheet1.xml');
  if(!stylesFile || !sheetFile) throw new Error('Expected XLSX parts missing');
  let styles=await stylesFile.async('string');
  const xfs=styles.match(/<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/);
  if(!xfs) throw new Error('Expected cellXfs missing');
  const styleIndex=Number(xfs[1]);
  styles=styles.replace(xfs[0],'<cellXfs count="'+(styleIndex+1)+'">'+xfs[2]+'<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>');
  if(/<numFmts[^>]*\/>/.test(styles)) {
    styles=styles.replace(/<numFmts[^>]*\/>/,'<numFmts count="1"><numFmt numFmtId="165" formatCode="dd.mm.yyyy"/></numFmts>');
  } else if(/<numFmts count="(\d+)">/.test(styles)) {
    styles=styles.replace(/<numFmts count="(\d+)">/,(_all,n)=>'<numFmts count="'+(Number(n)+1)+'"><numFmt numFmtId="165" formatCode="dd.mm.yyyy"/>');
  } else {
    styles=styles.replace(/(<styleSheet[^>]*>)/,'$1<numFmts count="1"><numFmt numFmtId="165" formatCode="dd.mm.yyyy"/></numFmts>');
  }
  zip.file('xl/styles.xml',styles);
  let sheet=await sheetFile.async('string');
  for(const ref of ['C2','C3']) sheet=sheet.replace(new RegExp('(<c r="'+ref+'"[^>]*?)>'),(match,attrs)=>attrs.replace(/ s="\d+"/g,'')+' s="'+styleIndex+'">');
  zip.file('xl/worksheets/sheet1.xml',sheet);
  const bytes=Buffer.from(await zip.generateAsync({type:'uint8array'}));
  const raw=XLSX.utils.sheet_to_json<any[]>(XLSX.read(bytes,{type:'buffer',raw:true}).Sheets.Kunden,{header:1,raw:false,defval:''});
  // The import library can expose the exact Excel serial (not its display).
  // The independent parser must validate that serial against the very same OOXML cell.
  expect(raw[1][2]).toMatch(/^\d+$/);
  expect(raw[2][2]).toMatch(/^\d+$/);
  await page.goto('/');
  await page.locator('.am-welcome input[type=file]').setInputFiles({
    name:'kunden-datumswerte.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:bytes
  });
  await page.getByRole('button',{name:'Schritt 5: Export'}).click();
  await page.getByRole('checkbox',{name:/Dieses Mailing benötigt keine GiroCodes/}).check();
  await expect(page.getByText('Export freigegeben')).toBeVisible();
  await expect(page.locator('.audit-compact-row').filter({hasText:'Unabhängige Excel-Rücklesung'})).toContainText('Bestanden');
  const comparison=await page.evaluate(async data=>{
    const {auditIndependentSource}=await import('/src/independentSourceAudit.ts');
    const xlsx=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const fields=['Land','PLZ','GeburtsdatumGruendung','Name'];
    const rows=[
      {id:'R000001',sourceRow:2,cells:{Land:'DE',PLZ:'67000',GeburtsdatumGruendung:'03.02.1980',Name:'Anna'}},
      {id:'R000002',sourceRow:3,cells:{Land:'DE',PLZ:'67001',GeburtsdatumGruendung:'25.11.2001',Name:'Berta'}}
    ];
    const exportText='\uFEFFAM_Datensatz_ID\tLand\tPLZ\tGeburtsdatumGruendung\tName\r\nR000001\tDE\t67000\t03.02.1980\tAnna\r\nR000002\tDE\t67001\t25.11.2001\tBerta';
    const encode=(str:string)=>{
      const result=new Uint8Array(str.length*2);
      for(let i=0;i<str.length;i++){const c=str.charCodeAt(i);result[2*i]=c&255;result[2*i+1]=c>>>8;}
      return result;
    };
    const good=await auditIndependentSource('daten.xlsx',xlsx,fields,rows,encode(exportText));
    const rawRows=rows.map((record,index)=>({...record,cells:{...record.cells,GeburtsdatumGruendung:index===0?'29254':'37220'}}));
    const serialText=exportText.replace('03.02.1980','29254').replace('25.11.2001','37220');
    const originalSerial=await auditIndependentSource('daten.xlsx',xlsx,fields,rawRows,encode(serialText));
    const changed=await auditIndependentSource('daten.xlsx',xlsx,fields,[{...rows[0],cells:{...rows[0].cells,GeburtsdatumGruendung:'04.02.1980'}},rows[1]],encode(exportText));
    const outputChanged=await auditIndependentSource('daten.xlsx',xlsx,fields,rows,encode(exportText.replace('03.02.1980','04.02.1980')));
    return {good,originalSerial,changed,outputChanged};
  },bytes.toString('base64'));
  expect(comparison.good.passed,comparison.good.reason).toBe(true);
  expect(comparison.originalSerial.passed,comparison.originalSerial.reason).toBe(true);
  expect(comparison.changed.passed).toBe(false);
  expect(comparison.outputChanged.passed).toBe(false);
});
