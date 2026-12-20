import { test, expect } from '@playwright/test';
import QRCode from 'qrcode';

const epc = [
  'BCD','002','1','SCT','','Max Mustermann','DE89370400440532013000',
  '','','','Spende für Kinder 2026'
].join('\n');

test('actual transparent PNG is decoded independently and matches exact EPC text',async({page})=>{
  await page.goto('/');
  const dataURL=await QRCode.toDataURL(epc,{
    errorCorrectionLevel:'M',margin:4,width:600,color:{dark:'#000000ff',light:'#00000000'}
  });
  const base64=dataURL.split(',')[1];
  const result=await page.evaluate(async({png,expected})=>{
    const {decodeGiroCodePng,assertGiroCodePng}=await import('/src/girocodeReadback.ts');
    const bytes=Uint8Array.from(atob(png),c=>c.charCodeAt(0));
    const decoded=await decodeGiroCodePng(bytes);
    await assertGiroCodePng(bytes,expected,'R000001');
    let mismatch='';
    try {await assertGiroCodePng(bytes,expected.replace('2026','2027'),'R000002');}
    catch(e) {mismatch=(e as Error).message;}
    let damaged='';
    try {await assertGiroCodePng(Uint8Array.from([1,2,3]),expected,'R000003');}
    catch(e) {damaged=(e as Error).message;}
    return {decoded,mismatch,damaged};
  },{png:base64,expected:epc});
  expect(result.decoded).toBe(epc);
  expect(result.mismatch).toContain('R000002');
  expect(result.damaged).toContain('PNG');
});

test('multiple PNGs must retain distinct individual payment payloads',async({page})=>{
  await page.goto('/');
  const values=Array.from({length:10},(_,i)=>epc.replace('Spende für Kinder 2026','Spende Nr '+(i+1)));
  const pngs=await Promise.all(values.map(v=>QRCode.toDataURL(v,{errorCorrectionLevel:'M',margin:4,width:600,color:{dark:'#000000ff',light:'#00000000'}})));
  const actual=await page.evaluate(async({pngs,values})=>{
    const {assertGiroCodePng}=await import('/src/girocodeReadback.ts');
    const returned:string[]=[];
    for(let i=0;i<pngs.length;i++){
      const b=Uint8Array.from(atob(pngs[i].split(',')[1]),c=>c.charCodeAt(0));
      await assertGiroCodePng(b,values[i],'R'+String(i+1).padStart(6,'0'));
      returned.push(values[i]);
    }
    const swapped=Uint8Array.from(atob(pngs[1].split(',')[1]),c=>c.charCodeAt(0));
    let blocked=false;
    try{await assertGiroCodePng(swapped,values[0],'R000001');}
    catch{blocked=true;}
    return {count:returned.length,blocked};
  },{pngs,values});
  expect(actual).toEqual({count:10,blocked:true});
});
