import JSZip from 'jszip';

export type IndependentRow = { id: string; sourceRow: number; cells: Record<string, string> };
export type IndependentResult = { passed: boolean; recordCount: number; fieldCount: number; reason: string };

/** Independent OOXML/CSV reader: NEVER call SheetJS or the imported row snapshot here. */
const nodes = (parent: Element | Document, name: string): Element[] =>
  Array.from(parent.getElementsByTagName('*')).filter(el => el.localName === name);
const direct = (parent: Element, name: string): Element | undefined =>
  Array.from(parent.children).find(el => el.localName === name);
function xml(raw: string): Document {
  const parsed = new DOMParser().parseFromString(raw, 'application/xml');
  if (nodes(parsed, 'parsererror').length) throw Error('Ungültige XML-Struktur.');
  return parsed;
}
/** Preserve only literal line endings proven to occur inside the original OOXML bytes. */
function xmlPreservingLiteralLineEndings(raw: string): Document {
  // XML 1.0 otherwise normalizes literal CR and CRLF to LF before DOM access.
  // Escaping first is not data normalization: it preserves the original bytes'
  // exact characters for independent verification of the same cell.
  // Only preserve line endings INSIDE cell text elements. Escaping
  // whitespace outside the root (e.g. after <?xml?>) is invalid XML.
  return xml(raw.replace(/(<(?:t|v)\b[^>]*>)([^<]*)(<\/(?:t|v)>)/g,
    (_whole,open:string,content:string,close:string) =>
      open + content.replace(/\r\n/g,'&#13;&#10;').replace(/\r/g,'&#13;') + close));
}
function lineEndingEquivalent(alternate:string, standard:string):boolean {
  return alternate!==standard && alternate.replace(/\r\n|\r/g,'\n')===standard;
}
function colIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/i)?.[0]?.toUpperCase();
  if (!letters) throw Error('Ungültige Zelladresse.');
  return Array.from(letters).reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}
/**
 * Interpret supported Excel date formats independently of SheetJS.
 * Never compare "approximately": convert the original OOXML serial only when
 * the cell's explicit number format unambiguously describes a calendar date.
 * Other numeric formats still fail closed.
 */
function excelDate(value: number, format: string, date1904: boolean): string | null {
  const cleaned = format.replace(/\\([.\/-])/g, '$1').replace(/\[\$-[^\]]+\]/g,'').trim();
  const supported = /^(dd|d|mm|m|yyyy|yy)([.\/-](dd|d|mm|m|yyyy|yy)){2}$/i;
  if (!supported.test(cleaned) || !Number.isFinite(value) || !Number.isInteger(value) || value < 1 || value > 2958465) return null;
  const days = Math.trunc(value);
  // Excel's 1900 calendar contains the non-existent date 1900-02-29.
  if (!date1904 && days === 60) return null;
  const epoch = Date.UTC(date1904 ? 1904 : 1899, date1904 ? 0 : 11, date1904 ? 1 : 30);
  const correction = !date1904 && days < 60 ? 1 : 0;
  const day = new Date(epoch + (days + correction) * 86400000);
  if (Number.isNaN(day.getTime())) return null;
  const y=day.getUTCFullYear(), m=day.getUTCMonth()+1, d=day.getUTCDate();
  return cleaned.replace(/yyyy|yy|dd|d|mm|m/gi, token=>{
    const t=token.toLowerCase();
    if(t==='yyyy')return String(y).padStart(4,'0');
    if(t==='yy')return String(y%100).padStart(2,'0');
    if(t==='dd')return String(d).padStart(2,'0');
    if(t==='d')return String(d);
    if(t==='mm')return String(m).padStart(2,'0');
    return String(m);
  });
}
function formatNumeric(value: string, style: number, formats: Map<number, string>, cellXfs: number[], date1904 = false): string {
  const number = Number(value);
  if (!Number.isFinite(number)) throw Error('Ungültiger numerischer Zellwert.');
  const id = cellXfs[style] ?? 0;
  const fmt = formats.get(id) || ({ 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'm/d/yy' } as Record<number,string>)[id];
  if (!fmt || fmt === 'General') return String(number);
  const dateFormat = fmt;
  const dateText=excelDate(number,dateFormat,date1904);
  if (dateText !== null) return dateText;
  if (/^0+$/.test(fmt)) return String(Math.trunc(number)).padStart(fmt.length, '0');
  if (fmt === '0') return String(Math.round(number));
  if (fmt === '0.00') return number.toFixed(2);
  if (fmt === '#,##0') return Math.round(number).toLocaleString('en-US');
  if (fmt === '#,##0.00') return number.toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2});
  if (fmt === '0%') return String(Math.round(number * 100)) + '%';
  if (fmt === '0.00%') return (number * 100).toFixed(2) + '%';
  // This is deliberately fail-closed: pretending to decode a date or a custom
  // monetary format can silently alter identifiers and payment values.
  throw Error('Nicht unabhängig auswertbares Excel-Zahlenformat ' + id + '.');
}
function relTarget(path: string): string {
  const parts = (path.startsWith('/') ? path.slice(1) : 'xl/' + path).split('/');
  const output: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') output.pop();
    else output.push(part);
  }
  return output.join('/');
}
type IndependentlyParsedGrid = {grid:string[][]; dateRawAliases:Map<string,string>; exactTextAliases:Map<string,string>; helperExcelErrorCells:Set<string>};
async function xlsxGrid(bytes: Uint8Array): Promise<IndependentlyParsedGrid> {
  const zip = await JSZip.loadAsync(bytes);
  const get = async (name: string) => {
    const entry = zip.file(name);
    if (!entry) throw Error('Fehlender XLSX-Bestandteil: ' + name);
    return xml(await entry.async('string'));
  };
  const workbook = await get('xl/workbook.xml');
  const relations = await get('xl/_rels/workbook.xml.rels');
  const sheet = nodes(workbook,'sheet')[0];
  if (!sheet) throw Error('Keine Excel-Tabelle vorhanden.');
  const rid = sheet.getAttribute('r:id') || sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
  const relation = nodes(relations,'Relationship').find(el => el.getAttribute('Id') === rid);
  if (!relation || relation.getAttribute('TargetMode') === 'External') throw Error('Excel-Arbeitsblatt nicht zuordenbar.');
  const target = relation.getAttribute('Target');
  if (!target) throw Error('Fehlendes Arbeitsblattziel.');
  const shared: string[] = [];
  const sharedAliases=new Map<number,string>();
  const sharedFile = zip.file('xl/sharedStrings.xml');
  if (sharedFile) {
    const rawShared=await sharedFile.async('string');
    const doc=xml(rawShared);
    const preserved=rawShared.includes('\r') ? xmlPreservingLiteralLineEndings(rawShared) : null;
    const alternate=preserved ? nodes(preserved,'si') : [];
    for (const [index,si] of nodes(doc,'si').entries()){
      const original=nodes(si,'t').map(el=>el.textContent || '').join('');
      shared.push(original);
      if (preserved){
        const exact=nodes(alternate[index],'t').map(el=>el.textContent || '').join('');
        if(lineEndingEquivalent(exact,original))sharedAliases.set(index,exact);
      }
    }
  }
  const formats = new Map<number,string>();
  let xfs: number[] = [];
  const stylesFile=zip.file('xl/styles.xml');
  if (stylesFile) {
    const styles=xml(await stylesFile.async('string'));
    for(const f of nodes(styles,'numFmt')) formats.set(Number(f.getAttribute('numFmtId')),f.getAttribute('formatCode') || '');
    const parent=nodes(styles,'cellXfs')[0];
    xfs=parent ? Array.from(parent.children).filter(e=>e.localName==='xf').map(x=>Number(x.getAttribute('numFmtId') || '0')) : [];
  }
  const workbookPr=nodes(workbook,'workbookPr')[0];
  const date1904=workbookPr?.getAttribute('date1904')==='1' || workbookPr?.getAttribute('date1904')==='true';
  const worksheetFile=zip.file(relTarget(target));
  if(!worksheetFile)throw Error('Fehlendes Excel-Arbeitsblatt.');
  const rawWorksheetXml=await worksheetFile.async('string');
  const worksheet=xml(rawWorksheetXml);
  // Independently decode *every* text-cell type with original raw line ends.
  // The alternate is accepted only for that cell's row+column, never globally.
  const exactTextByRef=new Map<string,string>();
  if (rawWorksheetXml.includes('\r')){
    const preservedSheet=xmlPreservingLiteralLineEndings(rawWorksheetXml);
    for(const c of nodes(preservedSheet,'sheetData').flatMap(el=>nodes(el,'c'))){
      const ref=c.getAttribute('r')||'';
      const type=c.getAttribute('t')||'';
      if(!ref || (type!=='str' && type!=='inlineStr'))continue;
      const value=type==='inlineStr'
        ?nodes(c,'t').map(el=>el.textContent||'').join('')
        :(direct(c,'v')?.textContent||'');
      exactTextByRef.set(ref,value);
    }
  }
  const exactTextAliases=new Map<string,string>();
  const dateRawAliases=new Map<string,string>();
  const helperExcelErrorCells=new Set<string>();
    const byRow=new Map<number,string[]>();
  for (const r of nodes(worksheet,'sheetData').flatMap(el=>Array.from(el.children).filter(x=>x.localName==='row'))) {
    const rowNo=Number(r.getAttribute('r'));
    if (!Number.isSafeInteger(rowNo) || rowNo < 1) throw Error('Ungültige Excel-Zeilennummer.');
    const values: string[]=[];
    for(const c of Array.from(r.children).filter(el=>el.localName==='c')){
      const ref=c.getAttribute('r') || '';
      const i=colIndex(ref);
      if (i>1000) throw Error('Zu viele Excel-Spalten.');
      const type=c.getAttribute('t') || '';
      const raw=direct(c,'v')?.textContent || '';
      let value='';
      if(type==='s'){const k=Number(raw);if(!Number.isSafeInteger(k)||k<0||k>=shared.length)throw Error('Ungültiger Shared-String-Verweis.');value=shared[k];}
      else if(type==='inlineStr') value=nodes(c,'t').map(e=>e.textContent||'').join('');
      else if(type==='str'||type==='d') value=raw;
      else if(type==='b') value=raw==='1'?'TRUE':'FALSE';
      else if(type==='e') {
        value=raw;
        // Verified OOXML error cells can be represented as empty by SheetJS with raw:false.
        // This is allowed only for a separately excluded diagnostic helper column.
        if (/^#(?:REF!|DIV\/0!|VALUE!|N\/A|NAME\?|NUM!|NULL!|SPILL!|CALC!|FIELD!|GETTING_DATA|BLOCKED!|UNKNOWN!|CONNECT!|BUSY!)$/iu.test(raw))
          helperExcelErrorCells.add(rowNo+':'+i);
      }
      else if(raw!=='') {
        const style=Number(c.getAttribute('s')||'0');
        value=formatNumeric(raw,style,formats,xfs,date1904);
        // An independently verified Excel serial and its explicitly formatted
        // date are two exact representations of the same untouched source cell.
        // Record only that original cell's serial, not a generic date heuristic.
        const numericId=xfs[style] ?? 0;
        const fmt=formats.get(numericId) || (numericId===14 ? 'm/d/yy' : '');
        if (excelDate(Number(raw),fmt,date1904)===value && value!==String(Number(raw))) {
          dateRawAliases.set(rowNo+':'+i,String(Number(raw)));
        }
      }
      const exact=type==='s'
        ?sharedAliases.get(Number(raw))
        :exactTextByRef.get(ref);
      if(exact!==undefined && lineEndingEquivalent(exact,value))
        exactTextAliases.set(rowNo+':'+i,exact);
      values[i]=value;
    }
    if(byRow.has(rowNo))throw Error('Doppelte Excel-Zeilennummer.');
    byRow.set(rowNo,values);
  }
  if (!byRow.size) throw Error('Leere Arbeitsmappe.');
  const max=Math.max(...byRow.keys());
  if(max>1000000) throw Error('Excel-Zeilenlimit überschritten.');
  return {grid:Array.from({length:max},(_,i)=>byRow.get(i+1)||[]),dateRawAliases,exactTextAliases,helperExcelErrorCells};
}
function csvGrid(bytes: Uint8Array): string[][] {
  let raw: string;
  if(bytes[0]===255&&bytes[1]===254)raw=new TextDecoder('utf-16le',{fatal:true}).decode(bytes);
  else if(bytes[0]===254&&bytes[1]===255)raw=new TextDecoder('utf-16be',{fatal:true}).decode(bytes);
  else raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  raw=raw.replace(/^\uFEFF/,'');
  const first=raw.split(/\r?\n/,1)[0] || '';
  const delimiter=['\t',';',','].map(d=>({d,n:first.split(d).length})).sort((a,b)=>b.n-a.n)[0]?.d || ',';
  const out:string[][]=[]; let row:string[]=[];let field='';let quoted=false;
  for(let i=0;i<raw.length;i++){
    const c=raw[i];
    if(c==='"'){if(quoted&&raw[i+1]==='"'){field+='"';i++;}else if(!quoted&&field==='')quoted=true;else if(quoted)quoted=false;else throw Error('Mehrdeutiges CSV-Anführungszeichen.');}
    else if(!quoted && c===delimiter){row.push(field);field='';}
    else if(!quoted && (c==='\r'||c==='\n')){row.push(field);out.push(row);row=[];field='';if(c==='\r'&&raw[i+1]==='\n')i++;}
    else field+=c;
  }
  if(quoted)throw Error('Nicht geschlossenes CSV-Zitat.');
  if(field!==''||row.length){row.push(field);out.push(row);}
  return out;
}
function normalizedHeaders(header: string[]): string[] {return header.map((v,i)=>v||'Spalte '+(i+1));}
function readExport(bytes: Uint8Array): string[][] {
  if(bytes[0]!==255||bytes[1]!==254||bytes.length%2) throw Error('UTF-16LE-Kennung fehlt.');
  // The BOM is checked in raw bytes above; TextDecoder may consume it.
  const text=new TextDecoder('utf-16le',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'');
  return text.split('\r\n').map(line=>line.split('\t'));
}

/**
 * A separate, mandatory source-only verification. It runs immediately after import,
 * before sorting or preparing an export. Both readers must agree on the FULL
 * original spreadsheet: every nonempty physical row, every column, including
 * blank field values and EPC text that is excluded from the InDesign export.
 */
export async function auditWholeOriginalImport(
  fileName: string, originalBytes: Uint8Array, expectedHeaders: string[],
  importedRows: IndependentRow[]
): Promise<IndependentResult> {
  const fail=(reason:string):IndependentResult=>({passed:false,recordCount:0,fieldCount:0,reason});
  try {
    const ext=fileName.toLowerCase().split('.').pop();
    let grid:string[][];
    let dateRawAliases=new Map<string,string>();
    let exactTextAliases=new Map<string,string>();
    let helperExcelErrorCells=new Set<string>();
    if(ext==='xlsx'){
      const parsed=await xlsxGrid(originalBytes);
      grid=parsed.grid;
      dateRawAliases=parsed.dateRawAliases;
      exactTextAliases=parsed.exactTextAliases;
      helperExcelErrorCells=parsed.helperExcelErrorCells;
    }else if(ext==='csv'||ext==='txt')grid=csvGrid(originalBytes);
    else return fail('Unabhängige Originalprüfung für diesen Dateityp nicht verfügbar.');
    const headers=normalizedHeaders((grid[0]||[]).map(String));
    if(JSON.stringify(headers)!==JSON.stringify(expectedHeaders))
      return fail('Unterschiedliche Excel-Spalten oder Spaltenreihenfolge.');
    const nonemptySourceRows:number[]=[];
    for(let index=1;index<grid.length;index++) {
      const values=expectedHeaders.map((_,i)=>grid[index]?.[i]??'');
      if(values.some(v=>v!==''))nonemptySourceRows.push(index+1);
      // Nonempty values beyond the imported header are not silently ignored.
      if((grid[index]||[]).some((v,i)=>i>=expectedHeaders.length && v!==''))
        return fail('Nicht übernommene Zusatzspalte in Originalzeile '+(index+1));
    }
    if(nonemptySourceRows.length!==importedRows.length)
      return fail('Datensatzanzahl der zwei Original-Leser weicht ab.');
    if(new Set(importedRows.map(r=>r.id)).size!==importedRows.length ||
       new Set(importedRows.map(r=>r.sourceRow)).size!==importedRows.length)
      return fail('Doppelte IDs oder Originalzeilen.');
    const bySourceRow=new Map(importedRows.map(r=>[r.sourceRow,r]));
    let inspected=0;
    for(let index=0;index<nonemptySourceRows.length;index++){
      const sourceRow=nonemptySourceRows[index];
      const row=bySourceRow.get(sourceRow);
      if(!row)return fail('Originalzeile fehlt oder ist vertauscht: '+sourceRow);
      const expectedId='R'+String(index+1).padStart(6,'0');
      if(row.id!==expectedId)return fail('Datensatzkennung stimmt nicht zur Quellzeile: '+sourceRow);
      const original=grid[sourceRow-1]||[];
      for(let field=0;field<expectedHeaders.length;field++){
        const value=original[field]??'';
        const imported=row.cells[expectedHeaders[field]]??'';
        const dateAlias=dateRawAliases.get(sourceRow+':'+field);
        const exactTextAlias=exactTextAliases.get(sourceRow+':'+field);
        if(imported!==value && (dateAlias===undefined||imported!==dateAlias) &&
           (exactTextAlias===undefined||imported!==exactTextAlias) &&
           !(helperExcelErrorCells.has(sourceRow+':'+field) && /^dublette$/iu.test(expectedHeaders[field].trim()) && imported===''))
          return fail('Originalabweichung in Zeile '+sourceRow+' / '+expectedHeaders[field]);
        inspected++;
      }
    }
    return {passed:true,recordCount:nonemptySourceRows.length,fieldCount:inspected,reason:''};
  }catch(e){return fail(e instanceof Error?e.message:'Zweite unabhängige Originalprüfung fehlgeschlagen.');}
}

/** Every source field (including excluded EPC) is compared by source row + stable ID.
 * The resulting TXT is independently decoded and compared field by field.
 * Added InDesign-only columns are ignored here and checked separately by production logic.
 */
export async function auditIndependentSource(
  fileName: string,
  originalBytes: Uint8Array,
  expectedHeaders: string[],
  sorted: IndependentRow[],
  exportBytes: Uint8Array,
  extraOutputFields: string[] = [],
  excludedSourceFields: string[] = []
): Promise<IndependentResult> {
  const fail=(reason:string):IndependentResult=>({passed:false,recordCount:0,fieldCount:0,reason});
  try {
    const ext=fileName.toLowerCase().split('.').pop();
    let grid:string[][];
    let dateRawAliases=new Map<string,string>();
    let exactTextAliases=new Map<string,string>();
    let helperExcelErrorCells=new Set<string>();
    if(ext==='xlsx'){
      const parsed=await xlsxGrid(originalBytes);
      grid=parsed.grid;
      dateRawAliases=parsed.dateRawAliases;
      exactTextAliases=parsed.exactTextAliases;
      helperExcelErrorCells=parsed.helperExcelErrorCells;
    }
    else if(ext==='csv'||ext==='txt')grid=csvGrid(originalBytes);
    else return fail('Für diesen Dateityp ist die unabhängige Rücklesung noch nicht verfügbar.');
    const columns=normalizedHeaders((grid[0]||[]).map(String));
    if(JSON.stringify(columns)!==JSON.stringify(expectedHeaders))return fail('Spaltenschema stimmt nicht überein.');
    const source=grid.slice(1).map(r=>expectedHeaders.map((_,i)=>r[i]??''));
    const nonempty=source.filter(values=>values.some(v=>v!==''));
    if(nonempty.length!==sorted.length)return fail('Anzahl der Quelldatensätze weicht ab.');
    if(new Set(sorted.map(r=>r.id)).size!==sorted.length||new Set(sorted.map(r=>r.sourceRow)).size!==sorted.length)return fail('Doppelte IDs oder Quellzeilen.');
    const out=readExport(exportBytes);
    if(out.length!==sorted.length+1)return fail('Export-Zeilenzahl abweichend.');
    const outHeaders=out[0];
    if(outHeaders.length<2||!['AM_Datensatz_ID','AM_Interne_Datensatz_ID'].includes(outHeaders[0]))return fail('Export-ID fehlt.');
    const extras=new Set(extraOutputFields);
    if(new Set(outHeaders).size!==outHeaders.length)return fail('Doppelte Exportspalte.');
    for(const field of outHeaders.slice(1))if(!expectedHeaders.includes(field)&&!extras.has(field))return fail('Nicht zugeordnete Exportspalte.');
    for(const field of expectedHeaders){
      if(!outHeaders.includes(field)&&!excludedSourceFields.includes(field))return fail('Ungeprüft ausgeschlossene Quellspalte: '+field);
    }
    for(let index=0;index<sorted.length;index++){
      const record=sorted[index];
      const original=source[record.sourceRow-2];
      if(!original||!original.some(v=>v!==''))return fail('Quellzeile fehlt: '+record.sourceRow);
      const matchesOriginal=(fieldIndex:number,text:string):boolean=>{
        const cellValue=original[fieldIndex];
        const dateAlias=dateRawAliases.get(record.sourceRow+':'+fieldIndex);
        const exactTextAlias=exactTextAliases.get(record.sourceRow+':'+fieldIndex);
        return text===cellValue || (dateAlias!==undefined && text===dateAlias) ||
          (exactTextAlias!==undefined && text===exactTextAlias) ||
          (helperExcelErrorCells.has(record.sourceRow+':'+fieldIndex) &&
           /^dublette$/iu.test(expectedHeaders[fieldIndex].trim()) &&
           excludedSourceFields.includes(expectedHeaders[fieldIndex]) && text==='');
      };
      for(let j=0;j<expectedHeaders.length;j++){
        if(!matchesOriginal(j,record.cells[expectedHeaders[j]]??''))return fail('Originalabweichung in Zeile '+record.sourceRow+' / '+expectedHeaders[j]);
      }
      const output=out[index+1];
      if(!output||output.length!==outHeaders.length||output[0]!==record.id)return fail('Datensatz-ID oder Ausgabespalten verschoben: '+record.sourceRow);
      for(let j=1;j<outHeaders.length;j++){
        const field=outHeaders[j];
        if(extras.has(field))continue;
        const sourceIndex=expectedHeaders.indexOf(field);
        if(sourceIndex<0 || !matchesOriginal(sourceIndex,output[j]) ||
          output[j] !== (record.cells[field] ?? ''))return fail('Exportwert weicht ab: '+record.sourceRow+' / '+field);
      }
    }
    return {passed:true,recordCount:sorted.length,fieldCount:expectedHeaders.length,reason:''};
  } catch(e) {return fail(e instanceof Error?e.message:'Unabhängige Quellprüfung fehlgeschlagen.');}
}
