import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { readFile } from 'node:fs/promises';

const headers = ['Datensatz_ID','Vorname','Nachname','Firma','Land','PLZ','Ort','Straße','Hausnummer','Briefanrede','Zahlungsreferenz','Produktionsart'];
const source = Array.from({length:50},(_,i)=>{
  const n=i+1;
  return [`TEST-${String(n).padStart(3,'0')}`,`Vorname${n}`,`Nachname${51-n}`,n%5===0?`Firma ${n}`:'',n%7===0?'AT':'DE',String(10000+((n*719)%85000)).padStart(5,'0'),`Ort${n%9}`,`Teststraße${n%13}`,String(n%31+1),`Guten Tag ${n}`,`REF-${n}`,n%3===0?'Duplex':n%3===1?'Simplex':'Zwei Blätter'];
});
const workbook=XLSX.utils.book_new();
XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([headers,...source]),'Testdaten');
const fixture=Buffer.from(XLSX.write(workbook,{bookType:'xlsx',type:'buffer'}));
const profileRules=[
  [{field:'PLZ',direction:'asc'},{field:'Ort',direction:'asc'}],
  [{field:'PLZ',direction:'desc'},{field:'Nachname',direction:'asc'}],
  [{field:'Land',direction:'asc'},{field:'PLZ',direction:'asc'},{field:'Straße',direction:'asc'},{field:'Hausnummer',direction:'asc'}],
  [{field:'Nachname',direction:'asc'},{field:'Vorname',direction:'desc'}]
];
for(const [scenario,rules] of profileRules.entries()){
  test(`50 recipients: UI import, sort, ZIP export and full-field roundtrip #${scenario+1}`,async({page})=>{
    test.setTimeout(120000);
    await page.goto('/');
    const project={format:'adressmanager-project',version:1,projectId:`E2E-${scenario}`,title:`E2E_${scenario}`,headers,sortRules:rules.map((r,i)=>({id:i+1,...r})),paymentMapping:{recipient:'',iban:'',bic:'',amount:'',purpose:'',reference:''},epcColumn:'',exportFileName:'Variablen.txt'};
    await page.locator('.am-project-open input[type=file][accept=".amp,.json"]').setInputFiles({name:'e2e.amp',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await expect(page.getByText('Auftrag geladen. Bitte die aktuelle Excel-Datei auswählen.')).toBeVisible();
    await page.locator('.am-welcome input[type=file]').setInputFiles({name:'testdaten.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:fixture});
    await expect(page.getByText('50', {exact:true}).first()).toBeVisible();
    await page.getByRole('button',{name:'Schritt 5: Export'}).click();
    await page.getByRole('checkbox',{name:/Dieses Mailing benötigt keine GiroCodes/}).check();
    await expect(page.getByText('Export freigegeben')).toBeVisible();
    const [zipDownload]=await Promise.all([page.waitForEvent('download',{timeout:120000}),page.getByRole('button',{name:/Produktionspaket.*herunterladen/}).click()]);
    expect(zipDownload.suggestedFilename()).toMatch(/\.zip$/);
    const zip=await JSZip.loadAsync(await readFile(await zipDownload.path()));
    const bytes=await zip.file('Variablen.txt')?.async('uint8array');
    expect(bytes).toBeTruthy();
    expect(Array.from(bytes!.slice(0,2))).toEqual([255,254]);
    const parsed=new TextDecoder('utf-16le').decode(bytes!).replace(/^\uFEFF/,'').split('\r\n').map(line=>line.split('\t'));
    expect(parsed[0]).toEqual(['AM_Datensatz_ID',...headers,'AM_Nummerierung']);
    expect(parsed.length).toBe(51);
    const collator=new Intl.Collator('de',{numeric:true,sensitivity:'base'});
    const expected=source.map((cells,i)=>({cells,i})).sort((a,b)=>{
      for(const rule of rules){const index=headers.indexOf(rule.field);const cmp=collator.compare(a.cells[index],b.cells[index]);if(cmp)return rule.direction==='desc'?-cmp:cmp;}
      return a.i-b.i;
    });
    for(let i=0;i<expected.length;i++) expect(parsed[i+1]).toEqual([`R${String(expected[i].i+1).padStart(6,'0')}`,...expected[i].cells,`*${i+1}*`]);
    const manifest=JSON.parse(await zip.file('Produktionslauf.json')!.async('string'));
    expect(manifest.recordCount).toBe(50);
    expect(manifest.status).toBe('BESTANDEN');
  });
}
