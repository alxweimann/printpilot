import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

class Element {
  children=[];
  value='';
  constructor(tag){this.tag=tag;}
  append(...items){this.children.push(...items);}
  add(option){this.append(option);}
  replaceChildren(...items){this.children=items;}
  setAttribute(name,value){this[name]=value;}
  reportValidity(){return true;}
  click(){this.onclick?.();}
}
function editor(){
  const html=readFileSync(new URL('./web/index.html',import.meta.url),'utf8');
  const elements=new Map([...html.matchAll(/id="(act\w+)"/g)].map(([,id])=>[id,new Element(id)]));
  const memory=new Map(),requests=[];
  const script=readFileSync(new URL('./web/actions.mjs',import.meta.url),'utf8').replace(/^import .*$/m,'');
  const document={addEventListener(){},getElementById:id=>elements.get(id),createElement:tag=>new Element(tag)};
  const pdf=new File(['%PDF-1.6'],'Prüfung.pdf');
  const fetch=async(url,{body})=>{
    if(url.endsWith('validate')) return new Response('{}');
    const data=await body.arrayBuffer(),n=new DataView(data).getUint32(0);
    const config=JSON.parse(new TextDecoder().decode(data.slice(4,4+n)));
    requests.push(config);
    assert.equal(new TextDecoder().decode(data.slice(4+n)),'%PDF-1.6');
    return Response.json([{name:pdf.name,token:'abc',count:1,before:{errors:0,warnings:1},
      after:{errors:0,warnings:1},steps:[{count:1,pages:[1],skipped:{},remove_info_keys:[]}]}]);
  };
  vm.runInNewContext(script,{document,Option:class{},structuredClone,fetch,Blob,TextEncoder,URL,
    localStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)},currentPDF:()=>({file:pdf})});
  return {get:id=>elements.get('act'+id),memory,requests};
}
test('editor reorders and saves independent local profiles',async()=>{
  const {get,memory}=editor();
  get('Order').children[1].children[1].click();
  get('Name').value='Testliste';
  await get('Save').onclick();
  const saved=JSON.parse([...memory.values()][0]);
  assert.deepEqual(saved[0].steps.map(s=>s.action),['hair','white']);
  get('Clone').click();
  assert.equal(get('Order').children.length,3);
  assert.equal(saved[0].steps.length,2);
});
test('batch review binds UTF-8 filenames and invalidates on settings change',async()=>{
  const {get,requests}=editor();
  get('Current').click();
  await get('Plan').onclick();
  assert.equal(requests[0].files[0].name,'Prüfung.pdf');
  assert.equal(get('Approve').disabled,false,get('Status').textContent);
  get('Approve').checked=true;get('Approve').onchange();
  assert.equal(get('Apply').disabled,false);
  get('Ppi').oninput();
  assert.equal(get('Apply').disabled,true);
  assert.equal(get('Review').children.length,0);
});
test('edge actions reset object filters and use four physical margins',async()=>{
  const {get,memory}=editor();
  get('Order').children[1].children[0].click();
  const select=get('Step').children[1].children[0];
  select.value='stretch';
  select.oninput();
  await get('Save').onclick();
  const step=JSON.parse([...memory.values()][0])[0].steps[1];
  assert.deepEqual(step,{action:'stretch',target:[3,3,3,3]});
});
