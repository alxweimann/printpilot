// Shared validation for protected API and offline design demo.
export const CATEGORIES=['Papier','Folien','Tinte','Laminat','Verbrauchsmaterial'];
export const UNITS=['Bogen','Stück','m','m²','kg','l','ml','Rollen','Packungen','Kartons'];
export const WHOLE_UNITS=['Bogen','Stück','Rollen','Packungen','Kartons'];
export const MAX_MILLI=1000000000000;
export function cleanText(value,max,required=true,multiline=false){
 if(typeof value!=='string')return null;
 const s=value.trim();
 return (required&&!s)||s.length>max||(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(s)?null:s;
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
 const manufacturer=cleanText(data.manufacturer??'',100,false),format=cleanText(data.format??'',100,false),notes=cleanText(data.notes??'',400,false,true);
 const raw=data.grammage??'',grammage=raw===''?null:(typeof raw==='string'||typeof raw==='number')&&/^\d{1,4}$/.test(String(raw))?Number(raw):NaN;
 if(!sku||!name||!location||!CATEGORIES.includes(category)||!UNITS.includes(unit)||minimum_milli===null||manufacturer===null||format===null||notes===null||(grammage!==null&&(!Number.isInteger(grammage)||grammage<1||grammage>2000)))return null;
 return {sku,name,category,location,unit,minimum_milli,manufacturer,format,grammage,notes};
}
export function validateMovement(data,unit,stock_milli){
 const {direction}=data,quantity_milli=toMilli(data.quantity,unit),note=cleanText(data.note??'',300,direction==='count'),reference=cleanText(data.reference??'',100,false);
 if(!['in','out','count'].includes(direction)||quantity_milli===null||note===null||reference===null)return null;
 if(direction==='count'){
  if(!Number.isSafeInteger(stock_milli)||stock_milli<0||stock_milli>MAX_MILLI)return null;
  const delta=quantity_milli-stock_milli;
  return {direction:delta<0?'out':'in',quantity_milli:Math.abs(delta),note,reference,kind:'inventory',counted_milli:quantity_milli};
 }
 if(quantity_milli===0)return null;
 return {direction,quantity_milli,note,reference,kind:'regular',counted_milli:null};
}
// Static browser source: keep in sync with exported validators (covered by tests).
export const materialModelScript="const CATEGORIES=[\"Papier\",\"Folien\",\"Tinte\",\"Laminat\",\"Verbrauchsmaterial\"];\nconst UNITS=[\"Bogen\",\"Stück\",\"m\",\"m²\",\"kg\",\"l\",\"ml\",\"Rollen\",\"Packungen\",\"Kartons\"];\nconst WHOLE_UNITS=[\"Bogen\",\"Stück\",\"Rollen\",\"Packungen\",\"Kartons\"];\nconst MAX_MILLI=1000000000000;\nfunction cleanText(value,max,required=true,multiline=false){\n if(typeof value!=='string')return null;\n const s=value.trim();\n return (required&&!s)||s.length>max||(multiline?/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]/:/[\\u0000-\\u001f\\u007f]/).test(s)?null:s;\n}\nfunction toMilli(value,unit){\n if(typeof value!=='string'&&typeof value!=='number')return null;\n const s=String(value).trim();\n if(!/^\\d{1,10}(?:\\.\\d{1,3})?$/.test(s))return null;\n const [whole,fraction='']=s.split('.');\n const n=Number(whole)*1000+Number(fraction.padEnd(3,'0'));\n return n>MAX_MILLI||(WHOLE_UNITS.includes(unit)&&n%1000!==0)?null:n;\n}\nfunction validateArticle(data){\n const sku=cleanText(data.sku,60),name=cleanText(data.name,160),location=cleanText(data.location,100);\n const {category,unit}=data;\n const minimum_milli=toMilli(data.minimum,unit);\n const manufacturer=cleanText(data.manufacturer??'',100,false),format=cleanText(data.format??'',100,false),notes=cleanText(data.notes??'',400,false,true);\n const raw=data.grammage??'',grammage=raw===''?null:(typeof raw==='string'||typeof raw==='number')&&/^\\d{1,4}$/.test(String(raw))?Number(raw):NaN;\n if(!sku||!name||!location||!CATEGORIES.includes(category)||!UNITS.includes(unit)||minimum_milli===null||manufacturer===null||format===null||notes===null||(grammage!==null&&(!Number.isInteger(grammage)||grammage<1||grammage>2000)))return null;\n return {sku,name,category,location,unit,minimum_milli,manufacturer,format,grammage,notes};\n}\nfunction validateMovement(data,unit,stock_milli){\n const {direction}=data,quantity_milli=toMilli(data.quantity,unit),note=cleanText(data.note??'',300,direction==='count'),reference=cleanText(data.reference??'',100,false);\n if(!['in','out','count'].includes(direction)||quantity_milli===null||note===null||reference===null)return null;\n if(direction==='count'){\n  if(!Number.isSafeInteger(stock_milli)||stock_milli<0||stock_milli>MAX_MILLI)return null;\n  const delta=quantity_milli-stock_milli;\n  return {direction:delta<0?'out':'in',quantity_milli:Math.abs(delta),note,reference,kind:'inventory',counted_milli:quantity_milli};\n }\n if(quantity_milli===0)return null;\n return {direction,quantity_milli,note,reference,kind:'regular',counted_milli:null};\n}";
