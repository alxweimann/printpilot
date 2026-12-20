import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { readFile } from 'node:fs/promises';

const headers = ['Datensatz_ID','Vorname','Nachname','Firma','Land','PLZ','Ort','Straße','Hausnummer','Briefanrede','Zahlungsreferenz','Produktionsart'];
const special = ['Müller','Mueller','Änne','Özil','Groß','Straße','Émile','Zoë','Łukasz','François','李','😊','O’Connor','Müller-Mueller',''];
const rules = [{id:1,field:'Land',direction:'asc' as const},{id:2,field:'PLZ',direction:'asc' as const},{id:3,field:'Straße',direction:'asc' as const},{id:4,field:'Hausnummer',direction:'asc' as const}];
for (const count of [1000,10000]) {
  test(`hardening: ${count} rows, unicode, duplicates, empty fields, sort, ZIP full roundtrip`, async ({page}) => {
    test.setTimeout(count===10000 ? 600000 : 240000);
    const source = Array.from({length:count},(_,i)=>{
      const n=i+1;
      return [`TEST-${String(n).padStart(6,'0')}`,special[i%special.length],special[(i*7)%special.length],i%5===0?`Firma ${special[i%special.length]}`:'',i%7===0?'AT':i%11===0?'CH':'DE',String(10000+(n*719)%85000).padStart(5,'0'),`Ort${i%19}`,`Straße ${i%31}`,String(i%37+1),`Guten Tag ${special[i%special.length]}`,`REF-${n}`,i%3===0?'Duplex':i%3===1?'Simplex':'Zwei Blätter'];
    });
    const workbook=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([headers,...source]),'Testdaten');
    const fixture=Buffer.from(XLSX.write(workbook,{bookType:'xlsx',type:'buffer'}));
    await page.goto('/');
    const project={format:'adressmanager-project',version:1,projectId:`HARD-${count}`,title:`HARD_${count}`,headers,sortRules:rules,paymentMapping:{recipient:'',iban:'',bic:'',amount:'',purpose:'',reference:''},epcColumn:'',exportFileName:'Variablen.txt'};
    await page.locator('.am-project-open input[type=file][accept=".amp,.json"]').setInputFiles({name:'hardening.amp',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await expect(page.getByText('Auftrag geladen. Bitte die aktuelle Excel-Datei auswählen.')).toBeVisible();
    await page.locator('.am-welcome input[type=file]').setInputFiles({name:'hardening.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:fixture});
    await page.getByRole('button',{name:'Schritt 5: Export'}).click();
    await page.getByRole('checkbox',{name:/Dieses Mailing benötigt keine GiroCodes/}).check();
    await expect(page.getByText('Export freigegeben')).toBeVisible({timeout:120000});
    const [zipDownload]=await Promise.all([page.waitForEvent('download',{timeout:120000}),page.getByRole('button',{name:/Produktionspaket.*herunterladen/}).click()]);
    expect(zipDownload.suggestedFilename()).toMatch(/\.zip$/);
    const zip=await JSZip.loadAsync(await readFile(await zipDownload.path()));
    const bytes=await zip.file('Variablen.txt')?.async('uint8array');
    expect(bytes).toBeTruthy();
    expect(Array.from(bytes!.slice(0,2))).toEqual([255,254]);
    const parsed=new TextDecoder('utf-16le').decode(bytes!).replace(/^\uFEFF/,'').split('\r\n').map(line=>line.split('\t'));
    expect(parsed.length).toBe(count+1);
    expect(parsed[0]).toEqual(['AM_Datensatz_ID',...headers,'AM_Nummerierung']);
    const collator=new Intl.Collator('de',{numeric:true,sensitivity:'base'});
    const expected=source.map((cells,i)=>({cells,i})).sort((a,b)=>{
      for(const rule of rules){const index=headers.indexOf(rule.field);const cmp=collator.compare(a.cells[index],b.cells[index]);if(cmp)return rule.direction==='desc'?-cmp:cmp;}
      return a.i-b.i;
    });
    const seen=new Set<string>();
    for(let i=0;i<count;i++){
      const row=parsed[i+1];
      expect(row).toEqual([`R${String(expected[i].i+1).padStart(6,'0')}`,...expected[i].cells,`*${i+1}*`]);
      expect(seen.has(row[0])).toBe(false);
      seen.add(row[0]);
    }
    expect(seen.size).toBe(count);
    const manifest=JSON.parse(await zip.file('Produktionslauf.json')!.async('string'));
    expect(manifest.recordCount).toBe(count);
    expect(manifest.status).toBe('BESTANDEN');
  });
}
