// Shared validation for protected API and offline design demo.
export const CATEGORIES=['Papier','Folien','Tinte','Laminat','Verbrauchsmaterial'];
export const UNITS=['Bogen','Stück','m','m²','kg','l','ml','Rollen','Packungen','Kartons'];
export const WHOLE_UNITS=['Bogen','Stück','Rollen','Packungen','Kartons'];
export const MAX_MILLI=1000000000000;
export function cleanText(value,max,required=true){
 if(typeof value!=='string')return null;
 const s=value.trim();
 return (required&&!s)||s.length>max||/[\u0000-\u001f\u007f]/.test(s)?null:s;
}
export function toMilli(value,unit){
 if(typeof value!=='string'&&typeof value!=='number')return null;
 const s=String(value).trim();
 if(!/^\d{1,10}(?:\.\d{1,3})?$/.test(s))return null;
 const [whole,fraction='']=s.split('.');
 const n=Number(whole)*1000+Number(fraction.padEnd(3,'0'));
 return n>MAX_MILLI||(WHOLE_UNITS.includes(unit)&&n%1000!==0)?null:n;
}
export function validateArticle(data){
 const sku=cleanText(data.sku,60),name=cleanText(data.name,160),location=cleanText(data.location,100);
 const {category,unit}=data;
 const minimum_milli=toMilli(data.minimum,unit);
 if(!sku||!name||!location||!CATEGORIES.includes(category)||!UNITS.includes(unit)||minimum_milli===null)return null;
 return {sku,name,category,location,unit,minimum_milli};
}
export function validateMovement(data,unit){
 const {direction}=data,quantity_milli=toMilli(data.quantity,unit),note=cleanText(data.note??'',300,false);
 if(!['in','out'].includes(direction)||quantity_milli===null||quantity_milli===0||note===null)return null;
 return {direction,quantity_milli,note};
}
export const materialModelScript=[CATEGORIES,UNITS,WHOLE_UNITS,MAX_MILLI].map((v,i)=>'const '+['CATEGORIES','UNITS','WHOLE_UNITS','MAX_MILLI'][i]+'='+JSON.stringify(v)+';').join('\n')+'\n'+[cleanText,toMilli,validateArticle,validateMovement].map(f=>f.toString()).join('\n');
