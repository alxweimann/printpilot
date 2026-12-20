import {test,expect} from '@playwright/test';
import * as XLSX from 'xlsx';

test('simplified sorting and template slip preview use the selected row and EPC QR',async({page})=>{
 const epc1=['BCD','002','1','SCT','','Empfaenger Eins','DE89370400440532013000','','','','REF-EINS'].join('\n');
 const epc2=['BCD','002','1','SCT','','Empfaenger Zwei','DE89370400440532013000','','','','REF-ZWEI'].join('\n');
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([
   ['Land','PLZ','Strasse','HsNr','Vorname','Nachname','GiroCode'],
   ['DE','67000','Testgasse 2','2','Anna','Beispiel',epc1],
   ['DE','67000','Testgasse 3','3','Ben','Muster',epc2]
 ]),'Daten');
 await page.goto('/');
 await page.locator('.am-welcome input[type=file]').setInputFiles({
   name:'sepa-preview.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
   buffer:Buffer.from(XLSX.write(wb,{bookType:'xlsx',type:'buffer'}))
 });
 await page.getByRole('button',{name:'Schritt 4: Daten'}).click();
 await expect(page.getByLabel('Sortierfeld 1')).toHaveValue('Land');
 await expect(page.getByLabel('Sortierfeld 4')).toHaveValue('HsNr');
 await expect(page.getByLabel('Hausnummern-Sortierart')).toHaveValue('standard');
 await expect(page.getByText('Hausnummern (nur falls benötigt)')).toHaveCount(0);
 await expect(page.getByTestId('manual-sort-effective')).toContainText('Land');
 await page.getByRole('button',{name:'Überweisungsträger & GiroCode'}).click();
 await page.getByText('Überweisungsträger mit GiroCode ansehen').click();
 const slip=page.getByRole('img',{name:/Original-Überweisungsträger mit ausgefüllten Zahlungsdaten für Datensatz 1/});
 await expect(slip).toBeVisible();
 await expect(slip).toContainText('Empfaenger Eins');
 await expect(slip).not.toContainText('REF-EINS');
 await expect(page.locator('.am-sepa-qr-overlay')).toHaveAttribute('src',/^data:image\/png;base64,/);
 // The user's ORIGINAL 1024×557 template has a black rounded GiroCode frame
 // centered at x≈842, y≈146.5. Test actual rendered geometry, not text only.
 const placement=await page.locator('.am-sepa-original').evaluate(el=>{
   const base=el.getBoundingClientRect();
   const qr=el.querySelector('.am-sepa-qr-overlay')!.getBoundingClientRect();
   return {
     dx:Math.abs(qr.left+qr.width/2-(base.left+base.width*842/1024)),
     dy:Math.abs(qr.top+qr.height/2-(base.top+base.height*146.5/557)),
     qrWidth:qr.width,
     containerWidth:base.width
   };
 });
 expect(placement.dx).toBeLessThan(4);
 expect(placement.dy).toBeLessThan(4);
 expect(placement.qrWidth).toBeLessThan(placement.containerWidth*0.105);

 const template=await page.locator('.am-sepa-template-image').evaluate(img=>{
   const i=img as HTMLImageElement;
   return {width:i.naturalWidth,height:i.naturalHeight,byteLength:atob(i.src.split(',')[1]).length};
 });
 expect(template).toEqual({width:1024,height:557,byteLength:66455});
 await page.getByRole('button',{name:'Nächster →'}).click();
 await expect(page.getByRole('img',{name:/Original-Überweisungsträger mit ausgefüllten Zahlungsdaten für Datensatz 2/})).toContainText('Empfaenger Zwei');
 await expect(page.getByRole('img',{name:/Original-Überweisungsträger mit ausgefüllten Zahlungsdaten für Datensatz 2/})).not.toContainText('REF-ZWEI');
 await expect(page.locator('.am-sepa-qr-overlay')).toHaveAttribute('src',/^data:image\/png;base64,/);
});
