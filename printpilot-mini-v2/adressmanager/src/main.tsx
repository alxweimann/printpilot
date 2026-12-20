import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as XLSX from 'xlsx';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import './style.css';
import {integrated,startProtectedWorkspace} from './printpilotAccess';
import { sepaOriginalTemplate } from './sepaOriginalTemplate';
import { auditRecords } from './dataAudit';
import { checkGiroCodes } from './girocodePreflight';
import { assertGiroCodePng } from './girocodeReadback';
import { attachGirocodeImages } from './indesignQrMerge';
import { addMailingSequence } from './mailingSequence';
import { createRunManifest, fileManifest } from './productionRun';
import { duplicateProject, matchProjectHeaders, parseProject, projectSettingsEqual, serializeProject, type ProjectProfile } from './project';
import { initialPaymentMapping, parseEpc, paymentFields, type PaymentField, type PaymentMapping } from './payment';
import { formatEpcForQr, proposeEpcCorrections, validateEpcQr } from './epcCorrection';
import { resolveGiroPayload, type GiroSourceMode } from './giroSource';
import { auditIndependentSource, auditWholeOriginalImport, type IndependentResult } from './independentSourceAudit';
import { windowsGiroCmd, windowsGiroPowerShell, windowsGiroReadme } from './windowsGiroFix';

type RecordRow = { id: string; sourceRow: number; cells: Record<string, string>; fingerprint: string };
const checksum = (values: string[]) => JSON.stringify(values);
type SortRule = { id: number; field: string; direction: 'asc' | 'desc' };
const fieldByNames = (headers: string[], names: RegExp) => headers.find(h => names.test(h.trim())) || '';
const houseNumberField = (headers: string[]) => fieldByNames(headers, /^(hausnummer|hausnr\.?|hsnr\.?|hnr\.?|nr\.?)$/i);
const defaultRules = (headers: string[]): SortRule[] => {
  const patterns = [/^(land|country|laendercode|ländercode)$/iu, /^(plz|postleitzahl|postal.?code|zip)$/iu, /^(straße|strasse|str\.?|street)$/iu, /^(hausnummer|hausnr\.?|hsnr\.?|hnr\.?|nr\.?)$/iu];
  return patterns.flatMap(pattern => {
    const field = headers.find(h => pattern.test(h.trim()));
    return field ? [{id: headers.indexOf(field) + 1, field, direction: 'asc' as const}] : [];
  });
};
/**
 * Explicit derived sort key, solely for grouping a street address with a
 * separately designated house number. Never change source values.
 * Only unambiguous, exact terminal matches are permitted.
 */
const streetNameKey = (fullStreet: string, houseNumber: string): string | null => {
  const street = fullStreet.trim();
  const house = houseNumber.trim();
  if (!street || !/^\d+[a-z]?(?:[\/-]\d+[a-z]?)?$/iu.test(house)) return null;
  const end = street.match(/^(.*?)(?:\s+|,\s*)(\d+[a-z]?(?:[\/-]\d+[a-z]?)?)$/iu);
  if (!end || !end[1].trim()) return null;
  const addrHouse = end[2].toLocaleLowerCase('de');
  const selected = house.toLocaleLowerCase('de');
  // Source HsNr may contain 20 while the address contains 20A.
  const equivalent = addrHouse === selected || /^\d+$/u.test(selected) && addrHouse.startsWith(selected) && /^[a-z]$/iu.test(addrHouse.slice(selected.length));
  return equivalent ? end[1].trim() : null;
};
const sortValue = (row: RecordRow, field: string, numberField: string, streetField = '') => {
  if (field === '__street_name') return streetNameKey(row.cells[streetField] ?? '', row.cells[numberField] ?? '') ?? '';

  if (field === '__parity') {
    const raw = numberField ? (row.cells[numberField] ?? '') : '';
    const number = raw.match(/^\s*(\d+)/u);
    return number ? (Number(number[1]) % 2 === 1 ? '0' : '1') : '2';
  }
  return row.cells[field] ?? '';
};
/** The active house-number mode is a fixed postal hierarchy, not an optional
 * sort criterion that can be overridden by earlier unrelated fields. Never
 * mutate the operator's project profile or the original source records.
 */
/** Explicit sort priority only; no inferred or reordered criteria. */
const effectiveSortRules = (rules: SortRule[], _streetField: string, _houseField: string, _mode: 'none'|'standard'|'odd_even' = 'none'): SortRule[] => rules;
function App() {
  const [name, setName] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [project, setProject] = useState<ProjectProfile | null>(null);
  const [projectMessage, setProjectMessage] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [importSnapshot, setImportSnapshot] = useState<string[][]>([]);
  const [originalFileBytes, setOriginalFileBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState('');
  const [sortRules, setSortRules] = useState<SortRule[]>([]);
  const [selectedHouseColumn, setSelectedHouseColumn] = useState('');
  const [selectedStreetColumn, setSelectedStreetColumn] = useState('');
  const [houseSortMode, setHouseSortMode] = useState<'standard' | 'odd_even' | 'even_odd'>('standard');
  const [nextRuleId, setNextRuleId] = useState(2);
  const [step, setStep] = useState(0);
  const [preview, setPreview] = useState(0);
  const [advancedSort, setAdvancedSort] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [paymentMapping, setPaymentMapping] = useState<PaymentMapping>(initialPaymentMapping([]));
  const [epcColumn, setEpcColumn] = useState('');
  const [giroSourceMode, setGiroSourceMode] = useState<GiroSourceMode>('none');
  const [noGiroConfirmed, setNoGiroConfirmed] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [showPaymentPreview, setShowPaymentPreview] = useState(false);
  const [qrPreviewUrl, setQrPreviewUrl] = useState('');
  const [packageBusy, setPackageBusy] = useState(false);
  const [packageMessage, setPackageMessage] = useState('');
  const [readbackResult, setReadbackResult] = useState<{checked:number; total:number; passed:boolean}|null>(null);
  const [independentStatus, setIndependentStatus] = useState<{source:Uint8Array; bytes:Uint8Array; sorted:RecordRow[]; result:IndependentResult}|null>(null);
  const [sourceCrossCheck, setSourceCrossCheck] = useState<{source:Uint8Array; rows:RecordRow[]; result:IndependentResult}|null>(null);
  const dragId = useRef<number | null>(null);
  const dragTargetId = useRef<number | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [ruleMenu, setRuleMenu] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const steps = ['Datei', 'Felder', 'Prüfen', 'Daten', 'Export'];
  async function importFile(file: File) {
    setError(''); setRows([]); setImportSnapshot([]); setOriginalFileBytes(null); setSourceCrossCheck(null); setHeaders([]); setName(file.name); setStep(0);
    try {
      const originalBytes = new Uint8Array(await file.arrayBuffer());
      const book = XLSX.read(originalBytes, { type: 'array', raw: true });
      const sheet = book.Sheets[book.SheetNames[0]];
      const grid = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, { header: 1, raw: false, defval: '' });
      if (!grid.length) throw new Error('Die Datei enthält keine Daten.');
      const h = (grid[0] || []).map((x, i) => String(x || 'Spalte ' + (i + 1)));
      if (new Set(h).size !== h.length) throw new Error('Doppelte Spaltennamen. Bitte die Datei prüfen.');
      const records = grid.slice(1).map((line, i) => ({ line, sourceRow: i + 2 })).filter(({ line }) => line.some(v => String(v ?? '') !== '')).map(({ line, sourceRow }, i) => {
        const values = h.map((_, j) => String(line[j] ?? ''));
        return { id: 'R' + String(i + 1).padStart(6, '0'), sourceRow, cells: Object.fromEntries(h.map((key, j) => [key, values[j]])), fingerprint: checksum(values) };
      });
      if (project) {
        const match = matchProjectHeaders(project, h);
        if (!match.compatible) throw new Error('Datenquelle passt nicht zum gespeicherten Auftrag. Fehlende Felder: ' + (match.missing.join(', ') || 'keine') + '. Zusätzliche Felder: ' + (match.added.join(', ') || 'keine') + '. Keine Daten übernommen.');
      }
      // Recognize a GiroCode column by validating EVERY original EPC payload.
      // Never infer from the header alone and never rewrite the source values.
      const matchingEpcColumns = h.filter(field => records.length > 0 && records.every(record => {
        const value = record.cells[field] ?? '';
        return /^BCD\r?\n/u.test(value) && validateEpcQr(formatEpcForQr(value)) === null;
      }));
      const detectedEpcColumn = matchingEpcColumns.length === 1 ? matchingEpcColumns[0] : '';
      setImportSnapshot(grid.slice(1).map(line => h.map((_, j) => String(line[j] ?? '')))); setOriginalFileBytes(originalBytes); setHeaders(h); setRows(records); setSortRules(project ? project.sortRules : defaultRules(h));
      setSelectedHouseColumn(project?.houseNumberColumn || houseNumberField(h));
      setSelectedStreetColumn(project?.streetColumn || fieldByNames(h, /^(straße|strasse|str\.?|street)$/i));
      setHouseSortMode(project?.houseNumberMode || 'standard');
      setNextRuleId(100); setPreview(0); setAdvancedSort(false); setShowDetails(false); setPaymentMapping(project ? project.paymentMapping : initialPaymentMapping(h)); setEpcColumn(project ? project.epcColumn : detectedEpcColumn); setGiroSourceMode(project ? (project.giroSourceMode || 'none') : (detectedEpcColumn ? 'existing' : 'none')); setNoGiroConfirmed(false); setPaymentOpen(false); setStep(1);
    } catch (e) { setError(e instanceof Error ? e.message : 'Import fehlgeschlagen.'); }
  }
  function saveProject() {
    if (!rows.length || !headers.length) return;
    try {
      const title = projectTitle.trim();
      if (!title) throw new Error('Bitte einen Auftragsnamen eingeben.');
      const profile: ProjectProfile = {
        format: 'adressmanager-project', version: 1,
        projectId: project?.projectId || 'AM-' + Date.now().toString(36),
        title, headers: [...headers], sortRules: sortRules.map(r => ({ ...r })),
        houseNumberColumn: selectedHouseColumn, houseNumberMode: houseSortMode, streetColumn: selectedStreetColumn,
        paymentMapping: { ...paymentMapping }, epcColumn, giroSourceMode, exportFileName: 'Variablen.txt'
      };
      const json = serializeProject(profile);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = title.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 80) + '.amp';
      a.click();
      URL.revokeObjectURL(url);
      setProject(profile);
      setProjectMessage('Projektdatei gespeichert – ohne Empfänger- oder Zahlungsdaten.');
    } catch (e) { setProjectMessage(e instanceof Error ? e.message : 'Projekt konnte nicht gespeichert werden.'); }
  }
  function duplicateCurrentProject() {
    if (!project || !rows.length) return;
    try {
      const copy = duplicateProject(project, 'AM-' + Date.now().toString(36), projectTitle.trim() + ' – Kopie');
      setProject(copy); setProjectTitle(copy.title);
      setProjectMessage('Auftrag dupliziert. Bitte als eigene .amp-Datei speichern.');
    } catch (e) { setProjectMessage(e instanceof Error ? e.message : 'Duplizieren fehlgeschlagen.'); }
  }
  const currentProjectSettings = project && rows.length ? {
    ...project, title: projectTitle.trim(), headers, sortRules, paymentMapping, epcColumn, giroSourceMode,
    houseNumberColumn: selectedHouseColumn, houseNumberMode: houseSortMode, streetColumn: selectedStreetColumn
  } : null;
  const projectDirty = !!project && !!currentProjectSettings && !projectSettingsEqual(project, currentProjectSettings);
  async function openProject(file: File) {
    try {
      if (projectDirty && !confirm('Ungespeicherte Auftragseinstellungen verwerfen und anderen Auftrag öffnen?')) return;
      const profile = parseProject(await file.text());
      setProject(profile);
      setProjectTitle(profile.title);
      setRows([]); setHeaders([]); setImportSnapshot([]); setOriginalFileBytes(null); setStep(0);
      setProjectMessage('Auftrag geladen. Bitte die aktuelle Excel-Datei auswählen.');
      setError('');
    } catch (e) { setProjectMessage(e instanceof Error ? e.message : 'Projektdatei ungültig.'); }
  }
  const streetField = selectedStreetColumn;
  const separateNumber = selectedHouseColumn;
  const sortOptions = [...headers.map(h => ({ value: h, label: h })), { value: '__street_name', label: 'Straßenname ohne Hausnummer (manuell)' }, { value: '__parity', label: 'Hausnummern: ungerade / gerade (manuell)' }];
  const usesDerivedStreet = sortRules.some(rule => rule.field === '__street_name');
  // The selected raw street column can contain a full address; when the
  // operator explicitly maps it, compare its name only. No source changes.
  const usesMappedStreet = !!streetField && sortRules.some(rule => rule.field === streetField);
  const houseRuleActive = !!separateNumber && sortRules.some(rule => rule.field === separateNumber);
  const ambiguousStreet = usesDerivedStreet && streetField && separateNumber ? rows.filter(row => streetNameKey(row.cells[streetField] ?? '', row.cells[separateNumber] ?? '') === null) : [];
  const ambiguous = rows.filter(r => sortRules.some(rule => rule.field === '__parity') && !!separateNumber && !/^\s*\d+/u.test(r.cells[separateNumber] ?? ''));
  const appliedSortRules = sortRules;
  // Keep the operator's exact priority order. Numeric values are compared as
  // numbers (including decimals); text uses a natural German collator.
  const valueIsNumeric = (value: string) => /^-?\d+(?:[.,]\d+)?$/u.test(value.trim());
  // Compute numeric-field classification once per dataset instead of doing a
  // full scan for every sort comparison (important for 10,000+ mailpieces).
  const numericFields = useMemo(() => {
    const result = new Set<string>();
    for (const rule of appliedSortRules) {
      const field = rule.field;
      if (field === separateNumber || field === '__parity' ||
          (rows.some(row => (row.cells[field] ?? '').trim() !== '') &&
           rows.every(row => !((row.cells[field] ?? '').trim()) || valueIsNumeric(row.cells[field]) || /^\s*\d/u.test(row.cells[field])))) result.add(field);
    }
    return result;
  }, [rows, appliedSortRules, separateNumber]);
  const numericRule = (field: string) => numericFields.has(field);
  const collator = useMemo(() => new Intl.Collator('de', { numeric: true, sensitivity: 'base' }), []);
  const hasExplicitParityRule = appliedSortRules.some(r => r.field === '__parity');
  const compareRules = (a: RecordRow, b: RecordRow) => {
    for (const rule of appliedSortRules) {
      if (rule.field === separateNumber && houseSortMode !== 'standard' && !hasExplicitParityRule) {
        const ap=sortValue(a,'__parity',separateNumber);
        const bp=sortValue(b,'__parity',separateNumber);
        const parityCmp=ap.localeCompare(bp);
        if (parityCmp) return houseSortMode === 'even_odd' ? -parityCmp : parityCmp;
      }
      const aValue=rule.field === streetField && usesMappedStreet && houseRuleActive
        ? streetNameKey(a.cells[streetField] ?? '',a.cells[separateNumber] ?? '') ?? (a.cells[streetField] ?? '')
        : sortValue(a, rule.field, separateNumber, streetField);
      const bValue=rule.field === streetField && usesMappedStreet && houseRuleActive
        ? streetNameKey(b.cells[streetField] ?? '',b.cells[separateNumber] ?? '') ?? (b.cells[streetField] ?? '')
        : sortValue(b, rule.field, separateNumber, streetField);
      const cmp=numericRule(rule.field) && valueIsNumeric(aValue) && valueIsNumeric(bValue)
        ? Math.sign(Number(aValue.replace(',','.'))-Number(bValue.replace(',','.')))
        : collator.compare(aValue,bValue);
      if (cmp) return rule.direction === 'desc' ? -cmp : cmp;
    }
    return a.sourceRow - b.sourceRow;
  };
  const sorted = useMemo(() => [...rows].sort(compareRules), [rows, appliedSortRules, separateNumber, streetField, houseSortMode, usesMappedStreet, houseRuleActive]);
  // Independent consecutive-order verification catches lost/misordered rows and
  // is recalculated before the production export is enabled.
  const sortingVerified = !sortRules.length ? false :
    sorted.length === rows.length && sorted.every((row,index) =>
      index === 0 || compareRules(sorted[index-1],row) <= 0);
  const changeRule = (id: number, changes: Partial<SortRule>) => { setSortRules(old => old.map(r => r.id === id ? { ...r, ...changes } : r)); setPreview(0); };
  const moveRule = (index: number, delta: number) => { setSortRules(old => { const next = [...old]; const target = index + delta; if (target < 0 || target >= next.length) return old; [next[index], next[target]] = [next[target], next[index]]; return next; }); setPreview(0); };
  const reorderRule = (fromId: number, toId: number) => {
    if (fromId === toId) return;
    setSortRules(old => {
      const from = old.findIndex(rule => rule.id === fromId);
      const to = old.findIndex(rule => rule.id === toId);
      if (from < 0 || to < 0) return old;
      const next = [...old];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    setPreview(0);
  };
  const endDrag = (target: number | null) => {
    if (dragId.current !== null && target !== null) reorderRule(dragId.current, target);
    dragId.current = null;
    dragTargetId.current = null;
    setDraggingId(null);
    setDropTarget(null);
  };
  const duplicateSortFields = new Set(sortRules.map(r => r.field)).size !== sortRules.length;
  const sortBlocked = sortRules.length === 0 || ambiguous.length > 0 || duplicateSortFields || sortRules.length > 10 || !sortingVerified || (sortRules.some(rule => rule.field === '__parity') && !separateNumber) || (usesDerivedStreet && (!streetField || !separateNumber || streetField === separateNumber)) || (usesMappedStreet && houseRuleActive && streetField === separateNumber) || ambiguousStreet.length > 0;
  // Import integrity is checked before the operator configures sorting in step 4.

  const valid = rows.length === sorted.length && sorted.every(r => checksum(headers.map(h => r.cells[h] ?? '')) === r.fingerprint) && new Set(sorted.map(r => r.id)).size === rows.length;
  // "Dublette" is a technical Excel audit/helper column, not a merge field.
  // Exclude it from InDesign output regardless of SheetJS error-cell rendering.
  // The unmodified source column remains part of both full-original comparisons.
  const excludedDuplicateHelper = useMemo(() => headers.filter(h =>
    /^dublette$/iu.test(h.trim())
  ), [headers]);
  const mergeHeaders = useMemo(() => headers.filter(h =>
    !excludedDuplicateHelper.includes(h) && (h !== epcColumn || !rows.some(r => /[\t\r\n]/.test(r.cells[h] ?? '')))
  ), [headers, epcColumn, rows, excludedDuplicateHelper]);
  const excludedEpc = !!epcColumn && !mergeHeaders.includes(epcColumn);
  const excludedSourceFields = useMemo(() => [...(excludedEpc ? [epcColumn] : []), ...excludedDuplicateHelper], [excludedEpc, epcColumn, excludedDuplicateHelper]);
  const exportIdField = headers.includes('AM_Datensatz_ID') ? 'AM_Interne_Datensatz_ID' : 'AM_Datensatz_ID';
  const exportHeaders = useMemo(() => [exportIdField, ...mergeHeaders], [exportIdField, mergeHeaders]);
  const exportValue = (r: RecordRow) => [r.id, ...mergeHeaders.map(h => r.cells[h] ?? '')];
  const exportBytes = useMemo(() => {
    if (!rows.length || !headers.length) return null;
    if (exportHeaders.some(h => /[\t\r\n]/.test(h))) return null;
    if (sorted.some(r => mergeHeaders.some(h => /[\t\r\n]/.test(r.cells[h] ?? '')))) return null;
    const lines = [exportHeaders.join('\t'), ...sorted.map(r => exportValue(r).join('\t'))];
    const content = '\uFEFF' + lines.join('\r\n');
    const bytes = new Uint8Array(content.length * 2);
    for (let i = 0; i < content.length; i++) {
      const c = content.charCodeAt(i);
      bytes[i * 2] = c & 255;
      bytes[i * 2 + 1] = c >> 8;
    }
    return bytes;
  }, [rows, exportHeaders, sorted]);
  const exportAudit = useMemo(() => {
    if (!exportBytes || !rows.length || sorted.length !== rows.length || importSnapshot.length < Math.max(...rows.map(r => r.sourceRow - 1))) return false;
    if (new Set(sorted.map(r => r.id)).size !== sorted.length) return false;
    if (new Set(sorted.map(r => r.sourceRow)).size !== sorted.length) return false;
    const originalBySourceRow = new Map(rows.map(r => [r.sourceRow, r]));
    if (originalBySourceRow.size !== rows.length) return false;
    for (const record of sorted) {
      const original = originalBySourceRow.get(record.sourceRow);
      if (!original || original.id !== record.id) return false;
      const snapshot = importSnapshot[record.sourceRow - 2];
      if (!snapshot || JSON.stringify(headers.map(h => record.cells[h] ?? '')) !== JSON.stringify(snapshot)) return false;
    }
    if (exportBytes[0] !== 255 || exportBytes[1] !== 254 || exportBytes.length % 2) return false;
    let decoded = '';
    for (let i = 0; i < exportBytes.length; i += 2) decoded += String.fromCharCode(exportBytes[i] | (exportBytes[i + 1] << 8));
    if (!decoded.startsWith('\uFEFF')) return false;
    const records = decoded.slice(1).split('\r\n').map(line => line.split('\t'));
    if (JSON.stringify(records[0]) !== JSON.stringify(exportHeaders)) return false;
    if (records.length !== sorted.length + 1) return false;
    return sorted.every((r, i) => JSON.stringify(records[i + 1]) === JSON.stringify(exportValue(r)) && JSON.stringify(headers.map(h => r.cells[h] ?? '')) === JSON.stringify(importSnapshot[r.sourceRow - 2]));
  }, [rows, importSnapshot, sorted, headers, exportHeaders, exportBytes]);
  // Independent verification path: reparse retained original file bytes instead of trusting importSnapshot.
  const originalFileAudit = useMemo(() => {
    if (!originalFileBytes || !exportBytes || !exportAudit) return false;
    try {
      const book = XLSX.read(originalFileBytes, { type: 'array', raw: true });
      const sheet = book.Sheets[book.SheetNames[0]];
      if (!sheet) return false;
      const grid = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, { header: 1, raw: false, defval: '' });
      const originalHeaders = (grid[0] || []).map((v, i) => String(v || 'Spalte ' + (i + 1)));
      if (JSON.stringify(originalHeaders) !== JSON.stringify(headers)) return false;
      const source = grid.slice(1).map(line => headers.map((_, j) => String(line[j] ?? '')));
      const nonempty = source.filter(values => values.some(value => value !== ''));
      if (nonempty.length !== rows.length || sorted.length !== nonempty.length) return false;
      const expected = [exportHeaders, ...sorted.map(record => {
        const values = source[record.sourceRow - 2];
        if (!values || !values.some(value => value !== '')) throw new Error('Source row missing');
        return [record.id, ...mergeHeaders.map(h => values[headers.indexOf(h)])];
      })];
      const decoded = new TextDecoder('utf-16le', { fatal: true }).decode(exportBytes);
      if (exportBytes[0] !== 255 || exportBytes[1] !== 254) return false;
      const actual = decoded.replace(/^\uFEFF/, '').split('\r\n').map(line => line.split('\t'));
      return JSON.stringify(actual) === JSON.stringify(expected);
    } catch {
      return false;
    }
  }, [originalFileBytes, exportBytes, exportAudit, headers, mergeHeaders, exportHeaders, rows, sorted]);
  // Source-to-source verification uses original file bytes and every imported
  // record, including fields excluded from InDesign, before any export.
  useEffect(() => {
    let cancelled=false;
    setSourceCrossCheck(null);
    if(!originalFileBytes||!headers.length||!rows.length)return;
    void auditWholeOriginalImport(name,originalFileBytes,headers,rows)
      .then(result=>{if(!cancelled)setSourceCrossCheck({source:originalFileBytes,rows,result});})
      .catch(()=>{if(!cancelled)setSourceCrossCheck({source:originalFileBytes,rows,result:{passed:false,recordCount:0,fieldCount:0,reason:'Unabhängige Originalprüfung fehlgeschlagen.'}});});
    return ()=>{cancelled=true;};
  },[name,originalFileBytes,headers,rows]);
  const sourceCrossCheckReady=!!sourceCrossCheck?.result.passed &&
    sourceCrossCheck.source===originalFileBytes && sourceCrossCheck.rows===rows;
  const sourceCrossCheckReason=sourceCrossCheck?.result.reason || '';
  // Truly separate reader of the retained original XLSX XML/CSV bytes. Never
  // trust a comparison that belongs to an earlier import, sort or export.
  useEffect(() => {
    let cancelled = false;
    if (!originalFileBytes || !exportBytes || !sorted.length || !headers.length) {
      setIndependentStatus(null);
      return;
    }
    setIndependentStatus(null);
    void auditIndependentSource(name, originalFileBytes, headers, sorted, exportBytes, [], excludedSourceFields)
      .then(result => { if (!cancelled) setIndependentStatus({ source:originalFileBytes, bytes:exportBytes, sorted, result }); });
    return () => { cancelled = true; };
  }, [name, originalFileBytes, exportBytes, headers, sorted, excludedSourceFields]);
  const independentReady = !!independentStatus?.result.passed &&
    independentStatus.source === originalFileBytes &&
    independentStatus.bytes === exportBytes &&
    independentStatus.sorted === sorted;
  const independentAuditReason = independentStatus?.result.reason || '';
  const separatorIssues = useMemo(() => {
    const issues: { id: string; sourceRow: number; field: string; types: string[]; before: string; after: string }[] = [];
    const detect = (value: string) => {
      const types: string[] = [];
      if (value.includes('\t')) types.push('Tabulator');
      if (value.includes('\r') || value.includes('\n')) types.push('Zeilenumbruch');
      return types;
    };
    for (const field of mergeHeaders) {
      const types = detect(field);
      if (types.length) issues.push({ id: 'header', sourceRow: 1, field, types, before: field, after: field.replace(/[\t\r\n]+/g, ' ') });
    }
    for (const row of rows) for (const field of mergeHeaders) {
      const value = row.cells[field] ?? '';
      const types = detect(value);
      if (types.length) issues.push({ id: row.id, sourceRow: row.sourceRow, field, types, before: value, after: value.replace(/[\t\r\n]+/g, ' ') });
    }
    return issues;
  }, [rows, mergeHeaders]);
  const epcProposals = useMemo(() => giroSourceMode === 'existing' && epcColumn ? sorted.flatMap(row => {
    const raw = row.cells[epcColumn] || '';
    if (formatEpcForQr(raw) === raw) return [];
    return proposeEpcCorrections(raw).map(proposal => ({ rowId: row.id, sourceRow: row.sourceRow, field: epcColumn, before: proposal.before, after: proposal.after, code: proposal.code, line: proposal.line }));
  }) : [], [giroSourceMode, epcColumn, sorted]);
  const dataIssues = useMemo(() => auditRecords(headers, rows), [headers, rows]);
  const blockingDataIssues = dataIssues.filter(issue => issue.severity === 'error');
  const [showDataIssues, setShowDataIssues] = useState(false);
  const [showSeparatorDetails, setShowSeparatorDetails] = useState(false);
  const unsafe = separatorIssues.length > 0 || blockingDataIssues.length > 0;
  const importReady = valid && !unsafe;
  const reportReady = valid && exportAudit && originalFileAudit && !unsafe && !sortBlocked && sourceCrossCheckReady && independentReady && !!exportBytes && rows.length > 0;
  function downloadReport() {
    const report = {
      schema: 'adressmanager-audit-v1',
      createdAt: new Date().toISOString(),
      application: 'AdressManager 2.0',
      status: reportReady ? 'BESTANDEN' : 'GESPERRT',
      outputFile: 'Variablen.txt',
      outputEncoding: 'UTF-16LE mit BOM',
      sourceRecordCount: rows.length,
      outputRecordCount: sorted.length,
      fieldCount: exportHeaders.length,
      generatedJoinIdColumn: exportIdField,
      excludedFromMerge: excludedSourceFields,
      dataQualityIssues: dataIssues.map(issue => ({ sourceRow: issue.sourceRow, rowId: issue.rowId, field: issue.field, severity: issue.severity, code: issue.code })),
      epcCorrections: { proposed: epcProposals.length, affectedRecords: new Set(epcProposals.map(proposal => proposal.rowId)).size, method: 'guarded_derived_only_automatic', appliedToQrExport: epcProposals.length, codes: [...new Set(epcProposals.map(proposal => proposal.code))], detailsInProductionPackage: true },
      sortRules: appliedSortRules.map((rule, index) => ({ priority: index + 1, field: sortOptions.find(option => option.value === rule.field)?.label || (rule.field === '__parity' ? 'Ungerade vor gerade' : rule.field), direction: rule.direction })),
      houseNumberSorting: { paritySourceColumn: sortRules.some(rule => rule.field === '__parity') ? selectedHouseColumn : null, mode: 'manual', criteriaAreAppliedInUserOrder: true },
      checks: {
        internalRecordCheck: valid,
        sortAndSeparatorRules: !unsafe && !sortBlocked,
        importedValuesAndOutputBytes: exportAudit,
        originalFileReparseAndOutput: originalFileAudit,
        independentOriginalParserAndFullRecordReadback: independentReady,
        independentWholeOriginalTwoReaderComparison: sourceCrossCheckReady
      },
      limitations: [
        'Unabhängige Rücklesung für XLSX, CSV und TXT; ältere XLS-Dateien sowie unklare Zahlenformate werden aus Sicherheitsgründen nicht automatisch freigegeben.',
        'Keine Prüfung der inhaltlichen Richtigkeit der importierten Kundendaten.',
        'Kein Nachweis einer tatsächlich erfolgten Dateispeicherung oder Verarbeitung in InDesign.'
      ]
    };
    const data = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url; link.download = 'AdressManager_Pruefprotokoll.json'; link.click();
    URL.revokeObjectURL(url);
  }
  // Separate payment export: derive every field from its own complete sorted source record.
  const paymentExport = useMemo(() => {
    if (!rows.length || !valid || sortBlocked) return { ready: false, reason: 'Datensätze oder Sortierung sind noch nicht freigegeben.', bytes: null as Uint8Array | null, missing: 0 };
    const ids = sorted.map(r => r.id);
    if (ids.some(id => !id.trim()) || new Set(ids).size !== rows.length) return { ready: false, reason: 'Datensatz-IDs fehlen oder sind nicht eindeutig.', bytes: null as Uint8Array | null, missing: 0 };
    const columns = [exportIdField, 'Empfaenger', 'IBAN', 'BIC', 'Betrag', 'Verwendungszweck', 'Referenz'];
    const values = sorted.map(row => {
      const epc = epcColumn ? parseEpc(row.cells[epcColumn] || '') : null;
      return [row.id, ...paymentFields.map(field => giroSourceMode === 'existing' ? (epc?.[field.key] || '') : paymentMapping[field.key] ? (row.cells[paymentMapping[field.key]] || '') : '')];
    });
    const unsafeFields = values.some(line => line.some(value => /[\t\r\n]/.test(value)));
    const missing = values.filter(line => !line[1].trim() || !line[2].trim()).length;
    if (unsafeFields) return { ready: false, reason: 'Tabulatoren oder Zeilenumbrüche in Zahlungsfeldern: Export gesperrt.', bytes: null, missing };
    if (missing) return { ready: false, reason: missing + ' Datensätze ohne Empfänger oder IBAN: Export gesperrt.', bytes: null, missing };
    const text = '\uFEFF' + [columns.join('\t'), ...values.map(line => line.join('\t'))].join('\r\n');
    const bytes = new Uint8Array(text.length * 2);
    for (let i = 0; i < text.length; i++) { const code = text.charCodeAt(i); bytes[i * 2] = code & 255; bytes[i * 2 + 1] = code >>> 8; }
    const decoded = new TextDecoder('utf-16le').decode(bytes).replace(/^\uFEFF/, '').split('\r\n').map(line => line.split('\t'));
    const checked = decoded.length === rows.length + 1 && JSON.stringify(decoded[0]) === JSON.stringify(columns) && values.every((line, i) => JSON.stringify(line) === JSON.stringify(decoded[i + 1])) && sorted.every((row, i) => row.id === values[i][0] && headers.every(h => row.cells[h] === importSnapshot[row.sourceRow - 2]?.[headers.indexOf(h)]));
    return { ready: checked, reason: checked ? '' : 'Zahlungsdaten-Abgleich fehlgeschlagen.', bytes: checked ? bytes : null, missing };
  }, [headers, rows, sorted, epcColumn, paymentMapping, giroSourceMode, valid, sortBlocked, exportIdField, importSnapshot]);
  const paymentReady = reportReady && paymentExport.ready && !!paymentExport.bytes;
  // Source EPC data stay untouched. Only unambiguous technical padding is fixed in the derived QR payload.
  const giroInputs = useMemo(() => sorted.map(row => ({
    id:row.id, sourceRow:row.sourceRow,
    ...resolveGiroPayload(row.cells, giroSourceMode, epcColumn, paymentMapping, true, (raw) => formatEpcForQr(raw))
  })),[sorted,giroSourceMode,epcColumn,paymentMapping]);
  // Visual preview only: the production ZIP still has its own PNG decode and EPC checks.
  useEffect(() => {
    let cancelled=false;
    const item=giroInputs[preview];
    if (giroSourceMode==='none' || !item || item.error || validateEpcQr(item.payload)!==null) {
      setQrPreviewUrl('');return;
    }
    setQrPreviewUrl('');
    void QRCode.toDataURL(item.payload,{errorCorrectionLevel:'M',margin:2,width:260,color:{dark:'#000000ff',light:'#ffffffff'}})
      .then(url=>{if(!cancelled)setQrPreviewUrl(url);})
      .catch(()=>{if(!cancelled)setQrPreviewUrl('');});
    return ()=>{cancelled=true;};
  },[giroInputs,preview,giroSourceMode]);
    const giroCodePreflight = useMemo(() => giroSourceMode === 'none'
    ? { total:0, valid:0, invalid:0, proposedChanges:0, affectedRecords:0, issues:[] as {rowId:string;sourceRow:number;reason:string;fixable:boolean}[] }
    : checkGiroCodes(giroInputs.map(x=>({id:x.id,sourceRow:x.sourceRow,epc:x.payload})),false),
    [giroSourceMode,giroInputs]);
  const invalidGiroSources = giroInputs.filter(x=>x.error!==null);
  const qrValidation = {
    valid: giroSourceMode !== 'none' && giroCodePreflight.total === rows.length && rows.length > 0 && giroCodePreflight.invalid === 0 && invalidGiroSources.length === 0,
    invalid: invalidGiroSources.length,
    reason: giroSourceMode === 'none' ? 'GiroCodes sind ausdrücklich deaktiviert.' :
      invalidGiroSources.length ? invalidGiroSources.length + ' GiroCode-Quelldaten sind ungültig.' : ''
  };
  const includePaymentPackage = giroSourceMode !== 'none' && paymentReady && qrValidation.valid;
  const exportApproved = reportReady && (giroSourceMode === 'none' ? noGiroConfirmed : (qrValidation.valid && paymentReady));
  const packageReady = exportApproved && !packageBusy;
  async function downloadProductionPackage() {
    if (!packageReady || !exportBytes || !originalFileBytes) return;
    if (!sourceCrossCheckReady || !independentReady) { setPackageMessage('Export gesperrt: Doppelter Originalabgleich nicht bestanden.'); return; }
    if (giroSourceMode !== 'none' && (!qrValidation.valid || giroCodePreflight.total !== sorted.length)) {
      setPackageMessage('Export gesperrt: GiroCode-Vorprüfung nicht bestanden.'); return;
    }
    setPackageBusy(true); setPackageMessage(''); setReadbackResult(null);
    try {
      const runId = 'RUN-' + new Date().toISOString().replace(/[^0-9]/g, '') + '-' + Math.random().toString(36).slice(2, 8);
      const zip = new JSZip();
      const files: { name: string; bytes: Uint8Array }[] = [{ name: 'Variablen.txt', bytes: exportBytes }];
      if (includePaymentPackage) {
        if (!paymentExport.bytes) throw new Error('Zahlungsdaten konnten nicht erstellt werden.');
        files.push({ name: 'Ueberweisungstraeger_InDesign.txt', bytes: paymentExport.bytes });
        const mapping: string[][] = [[exportIdField, 'QR_Datei']];
        const qrIds = new Set<string>();
        const qrPaths: string[] = [];
        let checkedPngs = 0;
        // Repeat the preflight directly before any PNG encoding (also guards against stale UI state).
        const lastCheck = checkGiroCodes(giroInputs.map(item => ({ id:item.id, sourceRow:item.sourceRow, epc:item.payload })), false);
        if (lastCheck.invalid || lastCheck.total !== rows.length) throw new Error('GiroCode-Vorprüfung: ' + lastCheck.invalid + ' ungültige Datensätze. Es wurden keine PNGs erzeugt.');
        for (const row of sorted) {
          if (qrIds.has(row.id)) throw new Error('Doppelte QR-ID.');
          qrIds.add(row.id);
          const filename = 'QR/' + row.id + '.png';
          const payload = giroInputs.find(item=>item.id===row.id)?.payload ?? '';
          const symbol = QRCode.create(payload, { errorCorrectionLevel: 'M' });
          if (symbol.version > 13 || symbol.modules.size > 69) throw new Error('QR-Größe über EPC-Limit bei ' + row.id + '.');
          const dataUrl = await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 4, width: 600, color: { dark: '#000000ff', light: '#00000000' } });
          const encoded = dataUrl.split(',')[1];
          if (!encoded) throw new Error('QR-Erzeugung fehlgeschlagen.');
          const raw = atob(encoded);
          const pngBytes = Uint8Array.from(Array.from(raw, c => c.charCodeAt(0)));
          await assertGiroCodePng(pngBytes, payload, row.id);
          checkedPngs++;
          files.push({ name: filename, bytes: pngBytes });
          if (checkedPngs % 25 === 0 || checkedPngs === sorted.length) {
            setPackageMessage('GiroCode-Rückleseprüfung: ' + checkedPngs + ' / ' + sorted.length + ' PNGs geprüft.');
            // Yield briefly to display progress during large mailing exports.
            await new Promise<void>(resolve => setTimeout(resolve, 0));
          }
          mapping.push([row.id, filename]);
          qrPaths.push(filename);
        }
        if (mapping.length !== rows.length + 1 || qrIds.size !== rows.length || checkedPngs !== rows.length) throw new Error('QR-Zuordnung oder PNG-Rückleseprüfung unvollständig.');
        setReadbackResult({checked: checkedPngs, total: rows.length, passed: true});
        files[0] = { name: 'Variablen.txt', bytes: attachGirocodeImages(exportBytes, sorted.map(row => row.id), qrPaths) };
        const txt = '\uFEFF' + mapping.map(line => line.join('\t')).join('\r\n');
        const mappingBytes = new Uint8Array(txt.length * 2);
        for (let i = 0; i < txt.length; i++) { const c = txt.charCodeAt(i); mappingBytes[i * 2] = c & 255; mappingBytes[i * 2 + 1] = c >>> 8; }
        files.push({ name: 'QR_Zuordnung_InDesign.txt', bytes: mappingBytes });
        // Windows paths must be resolved only after the ZIP is extracted.
        // This optional tool generates a separate file and NEVER edits the validated source or QR images.
        files.push({ name: 'GiroCode_Windows_Start.cmd', bytes: new TextEncoder().encode(windowsGiroCmd) });
        files.push({ name: 'GiroCode_Windows_Pfade.ps1', bytes: new TextEncoder().encode(windowsGiroPowerShell) });
        files.push({ name: 'GiroCode_Windows_Anleitung.txt', bytes: new TextEncoder().encode(windowsGiroReadme) });
        if (giroSourceMode === 'existing' && epcProposals.length) {
          const correctionAudit = { schema: 'adressmanager-epc-corrections-v1', method: 'guarded_derived_only_automatic', originalUnchanged: true, codes: [...new Set(epcProposals.map(proposal => proposal.code))], sourceColumn: epcColumn, count: epcProposals.length, changes: epcProposals };
          files.push({ name: 'EPC_Korrekturen_Vorher_Nachher.json', bytes: new TextEncoder().encode(JSON.stringify(correctionAudit, null, 2)) });
        }
      }
      // Number the verified sorted recipients, not InDesign pages (for 2-sided jobs: pages 1, 3, 5 ...).
      files[0] = { name: 'Variablen.txt', bytes: addMailingSequence(files[0].bytes, sorted.map(row => row.id)) };
      // Re-read actual numbered bytes to verify every print number, sorted ID and row.
      const numbered = new TextDecoder('utf-16le', {fatal:true}).decode(files[0].bytes).replace(/^\uFEFF/u,'').split('\r\n').map(line=>line.split('\t'));
      const numberedIndex = numbered[0]?.indexOf('AM_Nummerierung') ?? -1;
      if (numberedIndex < 0 || numbered.length !== sorted.length + 1 ||
          numbered.some((line,index)=>index>0 && (line[0]!==sorted[index-1]?.id || line[numberedIndex]!=='*'+index+'*'))) {
        throw new Error('Nummerierungs-Rücklesung fehlgeschlagen: Briefnummer oder Datensatzzuordnung stimmt nicht.');
      }
      const finalIndependent = await auditIndependentSource(name, originalFileBytes, headers, sorted, files[0].bytes, ['AM_Nummerierung', '@GiroCode'], excludedSourceFields);
      if (!finalIndependent.passed || finalIndependent.recordCount !== sorted.length) throw new Error('Unabhängige Produktions-Rücklesung: ' + finalIndependent.reason);
      if (!sortingVerified || sorted.some((row,index)=>index>0 && compareRules(sorted[index-1],row)>0)) {
        throw new Error('Sortierprüfung vor Produktionsfreigabe fehlgeschlagen.');
      }
      const checksums = await Promise.all(files.map(f => fileManifest(f.name, f.bytes)));
      const sourceHash = await fileManifest('Originaldatei_nicht_im_ZIP', originalFileBytes);
      const manifest = createRunManifest({
        runId, createdAt: new Date().toISOString(), projectId: project?.projectId || null,
        recordCount: rows.length, fieldCount: exportHeaders.length + 1 + (includePaymentPackage ? 1 : 0), files: checksums, sourceSha256: sourceHash.sha256
      });
      for (const file of files) zip.file(file.name, file.bytes);
      zip.file('Produktionslauf.json', JSON.stringify(manifest, null, 2));
      zip.file('README.txt', 'AdressManager 2.0 – lokales Produktionspaket. Originaldatei ist NICHT enthalten. Wenn GiroCode-PNGs vorhanden sind, enthaelt Variablen.txt das Bildfeld @GiroCode mit relativen QR/-Dateipfaden. Auf Windows GiroCode_Windows_Start.cmd nach dem Entpacken starten und die erzeugte Variablen_Windows.txt als InDesign-Datenquelle verwenden; Anleitung siehe GiroCode_Windows_Anleitung.txt. Original und QR-Dateien werden dabei nicht veraendert. Das Datenfeld AM_Nummerierung nummeriert jeden Brief nach Sortierung fortlaufend mit *1*, *2*, *3* usw. Bei zweiseitigen Vorlagen das Feld nur auf der Vorderseite platzieren. ZIP vollstaendig entpacken, Variablen.txt und QR-Ordner zusammenlassen, im InDesign-Datenzusammenfuehrungsfenster @GiroCode in einen Grafikrahmen ziehen. Vor dem Druck Datensatzzuordnung und QR-Lesbarkeit kontrollieren. Produktionslauf.json enthaelt SHA-256-Pruefsummen ohne Empfaengerwerte. GiroCode PNGs werden vor dem ZIP-Export unabhaengig aus den erzeugten Bildern decodiert und mit dem freigegebenen EPC-Inhalt verglichen. Bei einer Abweichung wird der gesamte Export gesperrt.');
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const checkZip = await JSZip.loadAsync(blob);
      for (let i = 0; i < files.length; i++) {
        const entry = checkZip.file(files[i].name);
        if (!entry) throw new Error('ZIP-Vollständigkeitsprüfung fehlgeschlagen.');
        const uncompressed = await entry.async('uint8array');
        const verified = await fileManifest(files[i].name, uncompressed);
        if (verified.sha256 !== checksums[i].sha256 || verified.bytes !== checksums[i].bytes) throw new Error('ZIP-Prüfsumme stimmt nicht überein.');
      }
      const baseName = (projectTitle.trim() || name || 'AdressManager_Produktionspaket').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 80);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = baseName + '.zip'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setPackageMessage('Produktionspaket erstellt: ' + rows.length + ' Datensätze.' + (includePaymentPackage ? ' Alle ' + rows.length + ' GiroCode-PNGs erfolgreich rückgelesen.' : ''));
    } catch (e) { setReadbackResult(null); setPackageMessage('Export gesperrt: ' + (e instanceof Error ? e.message : 'Unbekannter Fehler.')); }
    finally { setPackageBusy(false); }
  }
  const selected = sorted[preview];
  const epcData = selected && epcColumn ? parseEpc(selected.cells[epcColumn] || '') : null;
  const paymentValue = (key: PaymentField) => selected ? (giroSourceMode === 'existing' ? epcData?.[key] || '' : (paymentMapping[key] ? selected.cells[paymentMapping[key]] || '' : '')) : '';
  const epcRecognized = giroSourceMode === 'existing' && epcColumn ? rows.filter(r => parseEpc(r.cells[epcColumn] || '') !== null).length : 0;
  const person = selected ? [selected.cells[fieldByNames(headers, /^vorname$/i)], selected.cells[fieldByNames(headers, /^nachname$/i)]].filter(Boolean).join(' ') : '';
  const address = selected ? selected.cells[streetField] || '' : '';
  const postal = selected ? [selected.cells[fieldByNames(headers, /^(plz|postleitzahl)$/i)], selected.cells[fieldByNames(headers, /^(ort|stadt)$/i)]].filter(Boolean).join(' ') : '';
  const summary = appliedSortRules.map(r => sortOptions.find(o => o.value === r.field)?.label || (r.field === '__parity' ? 'Ungerade vor gerade' : r.field)).join('  →  ');
  return <main className="am-app">
    <header className="am-header"><div className="brand"><div className="brand-icon">AM</div><div><h1>AdressManager</h1><p>{integrated ? 'PrintPilot · Lokale Adressverarbeitung' : 'Maximum Komfort. Maximum Sicherheit.'}</p></div></div><div className="am-header-tools">{integrated && <a className="pp-address-back" href="/">‹ PrintPilot</a>}<span className="am-version">2.0</span></div></header>
    <nav className="am-steps" aria-label="Arbeitsschritte"><div className="step-progress"><span style={{ width: ((step + 1) / steps.length * 100) + '%' }} /></div><div className="step-current"><span className="step-label">SCHRITT {String(step + 1).padStart(2, '0')} / 05</span><strong>{steps[step]}</strong></div><div className="step-actions">{steps.map((label, i) => <button key={label} className={i === step ? 'active' : ''} disabled={i > 0 && !rows.length} onClick={() => setStep(i)} aria-label={'Schritt ' + (i + 1) + ': ' + label} aria-current={i === step ? 'step' : undefined}><span className="step-dot">{i < step ? '✓' : i + 1}</span></button>)}</div></nav>
    <div className="am-project-toolbar">
      <div><strong>{project ? project.title : 'Aufträge lokal speichern'}</strong><p>Nur Einstellungen in der .amp-Datei – keine Empfängerdaten.</p></div>
      <div className="am-project-actions">
        <label className="am-project-open">Auftrag öffnen<input type="file" accept=".amp,.json" onChange={e => { const file = e.target.files?.[0]; if (file) void openProject(file); e.target.value = ''; }} /></label>
        {rows.length > 0 && <><input aria-label="Auftragsname" placeholder="Auftragsname" value={projectTitle} onChange={e => setProjectTitle(e.target.value)} /><button type="button" onClick={saveProject}>Auftrag speichern</button>{project && <button type="button" onClick={duplicateCurrentProject}>Duplizieren</button>}</>}
        {project && <button type="button" onClick={() => { if (projectDirty && !confirm('Ungespeicherte Auftragseinstellungen verwerfen?')) return; setProject(null); setProjectTitle(''); setProjectMessage('Neuer Auftrag.'); setRows([]); setHeaders([]); setStep(0); }}>Neuer Auftrag</button>}
      </div>
      {projectDirty && <p className="am-project-message" role="status">Ungespeicherte Auftragseinstellungen – bitte .amp-Datei erneut speichern.</p>}{projectMessage && <p className="am-project-message" role="status">{projectMessage}</p>}
    </div>
    {step === 0 && <section className="am-welcome"><div className="eyebrow">DEIN WORKSPACE</div><div className="welcome-art" aria-hidden="true"><div className="paper-sheet"><span/><span/><span/><span/></div><i>✓</i></div><h2>{project ? 'Auftrag bereit.' : 'Adressen. Einfach erledigt.'}</h2><p>{project ? 'Auftrag „' + project.title + '“ ist geladen. Nur die neue Excel-Datei auswählen – Sortierung und Feldzuordnung werden übernommen und geprüft.' : 'Eine Datei auswählen. Sicher prüfen. Fertig für InDesign.'}</p><label className="primary am-cta">Datei auswählen <span aria-hidden="true">↗</span><input type="file" accept=".xlsx,.xls,.csv,.txt" onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); }}/></label><div className="am-trust"><span className="trust-icon">✓</span> Originaldaten bleiben unverändert</div></section>}
    {step === 1 && <section className="am-panel"><div className="eyebrow">SCHRITT 02 · DATEIÜBERSICHT</div><h2>Deine Daten sind da.</h2><p>Deine Datei wurde eingelesen. AdressManager übernimmt die technischen Prüfungen.</p><div className="am-metrics"><div><strong>{rows.length}</strong><span>Datensätze</span></div><div><strong>{headers.length}</strong><span>Datenfelder</span></div></div><div className="am-surface"><div className="surface-title">Importierte Datei</div><strong className="file-name">{name}</strong><div className="chips">{headers.map(h => <span key={h}>{h}</span>)}</div></div></section>}
    {step === 2 && <section className="am-panel"><div className="eyebrow">SCHRITT 03 · AUTOMATISCHE KONTROLLE</div><h2>AdressManager prüft deine Daten.</h2><div className={'am-check ' + (importReady ? 'check-ok' : 'check-error')} role="status"><strong>{importReady ? '✓ Import und Datenformat geprüft' : valid ? 'Datensätze vollständig – Exportformat benötigt Klärung' : 'Datensatzzuordnung noch nicht bestätigt'}</strong><span>{rows.length} importiert · {sorted.length} zur Ausgabe</span></div><details className="am-quiet-details"><summary>Was wird automatisch geprüft?</summary><p>Keine manuelle GiroCode-Prüfung nötig: Zahlungsinhalte und QR-PNGs werden beim Erstellen des Produktionspakets automatisch kontrolliert und rückgelesen.</p></details>{unsafe && <div className="separator-diagnostics" role="status"><strong>Ausgabe benötigt eine technische Klärung</strong><p>{separatorIssues.length + blockingDataIssues.length} exportrelevante Auffälligkeiten erkannt. Originaldaten bleiben unverändert, die Ausgabe ist bis zur sicheren Lösung gesperrt.</p><button type="button" onClick={() => setShowSeparatorDetails(v => !v)}>{showSeparatorDetails ? 'Details ausblenden' : 'Technische Details ansehen'}</button>{showSeparatorDetails && <div className="separator-issue-list">{separatorIssues.slice(0,50).map(issue => <div className="separator-issue" key={issue.id + ':' + issue.field}><strong>Excel-Zeile {issue.sourceRow} · {issue.field}</strong><span>{issue.types.join(' und ')}</span><div><small>Originalwert</small><pre>{issue.before}</pre></div><div><small>Änderungsvorschlag – nicht angewendet</small><pre>{issue.after}</pre></div></div>)}{separatorIssues.length > 50 && <p>Weitere {separatorIssues.length - 50} Fälle im Prüfprotokoll.</p>}</div>}</div>}{dataIssues.length > 0 && <details className="am-surface"><summary>Weitere Hinweise zu Quelldaten ({dataIssues.length})</summary><div className="separator-issue-list">{dataIssues.slice(0,50).map(issue => <div className="separator-issue" key={issue.id}><strong>Excel-Zeile {issue.sourceRow} · {issue.field}</strong><span>{issue.message}</span></div>)}</div></details>}<details className="am-quiet-details"><summary>Standardsortierung</summary><p>Die Standardsortierung wird, soweit passende Spalten vorhanden sind, automatisch eingerichtet. Du kannst sie im nächsten Schritt anpassen.</p></details></section>}
     {step === 3 && <section className="am-panel"><div className="eyebrow">SCHRITT 04 · SORTIERUNG</div><h2>Auftrag einstellen</h2><p>Sortierung und GiroCodes für diesen Auftrag.</p>
      <div className="am-desktop-workspace"><div className="am-desktop-primary">
      <div className="am-surface sort-surface"><div className="sort-top"><div className="sort-emblem">⇅</div><div className="sort-top-text"><strong>Sortieren nach Priorität</strong><span>Bis zu 10 Kriterien – von oben nach unten · {rows.length} Datensätze</span></div><button type="button" className="sort-reset" onClick={() => {setSortRules(defaultRules(headers));setHouseSortMode("standard");setSelectedHouseColumn(houseNumberField(headers));setSelectedStreetColumn(fieldByNames(headers, /^(straße|strasse|str\.?|street)$/i));setPreview(0);}}>↺ Standard wiederherstellen</button></div><div className="am-sort-compact" aria-label="Sortierung nach Priorität">
        {sortRules.map((rule, i) => <div className="am-sort-item am-sort-compact-item" key={rule.id} data-sort-rule-id={rule.id}>
          <span className="sort-priority-number" aria-label={'Priorität ' + (i + 1)}>{i + 1}</span>
          <label className="am-sort-control am-sort-field">Feld
            <select aria-label={'Sortierfeld ' + (i + 1)} value={rule.field} onChange={e => changeRule(rule.id,{field:e.target.value})}>
              {sortOptions.map(o=><option key={o.value} value={o.value} disabled={sortRules.some(other=>other.id!==rule.id && other.field===o.value)}>{o.label}</option>)}
            </select>
          </label>
          {rule.field === separateNumber && !!separateNumber && <label className="am-sort-control am-sort-mode">Hausnummern
            <select aria-label="Hausnummern-Sortierart" value={houseSortMode} onChange={e=>{setHouseSortMode(e.target.value as 'standard'|'odd_even'|'even_odd');setPreview(0);}}>
              <option value="standard">Normal</option><option value="odd_even">Ungerade zuerst</option><option value="even_odd">Gerade zuerst</option>
            </select>
          </label>}
          <label className="am-sort-control am-sort-order">Reihenfolge
            <select aria-label={'Sortierrichtung ' + (i + 1)} className="sort-direction-select" value={rule.direction} onChange={e=>changeRule(rule.id,{direction:e.target.value as 'asc'|'desc'})}>
              <option value="asc">{numericRule(rule.field) ? '1–9' : 'A–Z'}</option>
              <option value="desc">{numericRule(rule.field) ? '9–1' : 'Z–A'}</option>
            </select>
          </label>
          <div className="am-sort-compact-actions" aria-label={'Sortierregel ' + (i + 1) + ' verschieben'}>
            <button type="button" className="sort-move-inline" aria-label={'Sortierkriterium ' + (i + 1) + ' nach oben'} disabled={i===0} onClick={()=>moveRule(i,-1)}>↑</button>
            <button type="button" className="sort-move-inline" aria-label={'Sortierkriterium ' + (i + 1) + ' nach unten'} disabled={i===sortRules.length-1} onClick={()=>moveRule(i,1)}>↓</button>
            <button type="button" className="am-sort-remove" aria-label={'Sortierkriterium ' + (i + 1) + ' entfernen'} disabled={sortRules.length===1} onClick={()=>{setSortRules(old=>old.filter(item=>item.id!==rule.id));setPreview(0);}}>×</button>
          </div>
        </div>)}
        <button type="button" className="add-sort" disabled={sortRules.length>=10 || sortRules.length>=sortOptions.length} onClick={()=>{
          const field=sortOptions.find(o=>!sortRules.some(rule=>rule.field===o.value))?.value;
          if(!field)return;
          setSortRules(old=>[...old,{id:nextRuleId,field,direction:'asc'}]);
          setNextRuleId(n=>n+1);setPreview(0);
        }}>+ Weiteres Kriterium</button>
      </div>
      {(usesDerivedStreet || sortRules.some(rule=>rule.field==='__parity') || (sortRules.some(rule=>rule.field===selectedHouseColumn) && !selectedHouseColumn)) && <details className="am-sort-special">
        <summary>Erweiterte Hausnummernzuordnung</summary>
        <div className="payment-fields">
          <label className="payment-field">Straßenfeld<select aria-label="Straßenspalte für Sortierschlüssel" value={selectedStreetColumn} onChange={e=>{setSelectedStreetColumn(e.target.value);setPreview(0);}}><option value="">Bitte auswählen</option>{headers.map(h=><option key={h} value={h}>{h}</option>)}</select></label>
          <label className="payment-field">Hausnummernfeld<select aria-label="Paritäts-Hausnummernspalte" value={selectedHouseColumn} onChange={e=>{setSelectedHouseColumn(e.target.value);setPreview(0);}}><option value="">Bitte auswählen</option>{headers.map(h=><option key={h} value={h}>{h}</option>)}</select></label>
        </div>
      </details>}
      <details className="am-sort-special am-sort-audit-preview">
        <summary>Sortierkontrolle ansehen</summary>
        <div data-testid="manual-sort-effective">Wirksame Sortierung: {summary || 'Keine Sortierung'}</div>
        <div data-testid="manual-sort-preview"><ol>{sorted.slice(0,12).map(row=><li key={row.id}>{appliedSortRules.filter(rule=>rule.field!=='__parity').map(rule=>rule.field==='__street_name' ? (streetNameKey(row.cells[streetField]??'',row.cells[separateNumber]??'')??'UNGÜLTIG') : row.cells[rule.field]??'').join(' · ')} <small>({row.id})</small></li>)}</ol></div>
      </details>
            {ambiguousStreet.length > 0 && <p role="alert" className="status bad">{ambiguousStreet.length} Anschriften ohne eindeutige Hausnummernzuordnung. Export gesperrt.</p>}
      </div>
      {sortRules.length === 0 && <div className="status bad">Bitte mindestens ein Sortierkriterium wählen. Export gesperrt.</div>}
      {ambiguous.length > 0 && <div className="status bad">{ambiguous.length} Adressen konnten nicht eindeutig aufgeteilt werden. Bitte prüfen; Export gesperrt.</div>}{duplicateSortFields && <div className="status bad">Ein Sortierfeld ist doppelt vergeben. Bitte korrigieren.</div>}
      <div className="am-surface payment-panel am-compact-payment">
        <button type="button" className="payment-toggle" onClick={() => setPaymentOpen(v => !v)} aria-expanded={paymentOpen}>
          <span><strong>Überweisungsträger &amp; GiroCode</strong><small>{giroSourceMode === 'existing' && epcColumn ? 'EPC-Spalte: ' + epcColumn : 'Zahlungsdaten & QR-Codes'}</small></span>
          <span aria-hidden="true">{paymentOpen ? '−' : '+'}</span>
        </button>
        {paymentOpen && <div className="payment-content">
          <label className="payment-field">GiroCode-Erzeugung
            <select aria-label="GiroCode-Erzeugung" value={giroSourceMode} onChange={e=>{setGiroSourceMode(e.target.value as GiroSourceMode);setNoGiroConfirmed(false);setShowPaymentPreview(false);}}>
              <option value="none">Ohne GiroCodes</option>
              <option value="existing">Vorhandene EPC-Spalte verwenden</option>
              <option value="generate">Aus einzelnen Zahlungsfeldern erzeugen</option>
            </select>
          </label>
          {giroSourceMode === 'none' && <label className="am-no-giro-option"><input type="checkbox" checked={noGiroConfirmed} onChange={e=>setNoGiroConfirmed(e.target.checked)}/> Dieses Mailing benötigt keine GiroCodes.</label>}
          {giroSourceMode === 'existing' && <>
            <div className="am-epc-source-row">
              <label className="payment-field">GiroCode-Quellspalte
                <select aria-label="GiroCode-Quellspalte" value={epcColumn} onChange={e => { setEpcColumn(e.target.value);setShowPaymentPreview(false); }}>
                  <option value="">Bitte wählen</option>
                  {headers.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
              </label>
              <div className={'am-epc-status ' + (qrValidation.valid ? 'is-valid' : 'is-invalid')} role="status">
                <strong>{qrValidation.valid ? '✓ ' + rows.length.toLocaleString('de-DE') + ' GiroCodes geprüft' : giroCodePreflight.invalid + ' GiroCodes fehlerhaft'}</strong>
                <small>{qrValidation.valid ? 'QR-Erzeugung bereit' : 'Ausgabe gesperrt, bis alle EPC-Daten gültig sind'}</small>
              </div>
            </div>
            {epcProposals.length > 0 && <details className="am-quiet-details"><summary>Technische EPC-Bereinigungen: {new Set(epcProposals.map(p => p.rowId)).size.toLocaleString('de-DE')}</summary><p>Nur die abgeleitete QR-Ausgabe wird technisch normalisiert und protokolliert. Die Kundendatei bleibt unverändert.</p></details>}
          </>}
          {giroSourceMode === 'generate' && <div className="payment-fields">
            {paymentFields.map(field => <label className="payment-field" key={field.key}>{field.label}
              <select aria-label={'Zahlungsfeld ' + field.label} value={paymentMapping[field.key]} onChange={e => setPaymentMapping(old => ({ ...old, [field.key]: e.target.value }))}>
                <option value="">Nicht zugeordnet</option>
                {headers.map(h => <option key={h} value={h}>{h}</option>)}
              </select>
            </label>)}
          </div>}
          {giroSourceMode !== 'none' && <div className="am-payment-compact-preview">
            <div className="am-payment-preview-head"><strong>Zahlungsdaten · Datensatz {preview + 1}</strong><button type="button" className="am-payment-more" onClick={() => setShowPaymentPreview(v => !v)} aria-expanded={showPaymentPreview}>{showPaymentPreview ? 'Weniger anzeigen' : 'Details anzeigen'}</button></div>
            <div className="am-payment-key-values">
              <div><span>Empfänger</span><strong>{paymentValue('recipient') || '—'}</strong></div>
              <div><span>IBAN</span><strong>{paymentValue('iban') || '—'}</strong></div>
              <div><span>Verwendungszweck</span><strong>{paymentValue('purpose') || '—'}</strong></div>
            </div>
            {showPaymentPreview && <div className="am-payment-extended" aria-label="Vollständige Zahlungsdaten">
              {paymentFields.filter(field => !['recipient','iban','purpose'].includes(field.key)).map(field => <div key={field.key}><span>{field.label}</span><strong>{paymentValue(field.key) || '—'}</strong></div>)}
              <div className="am-payment-readonly-note">Anzeige der EPC-Inhalte bzw. zugeordneten Felder. Die Sicherheitsprüfung erfolgt automatisch beim Export.</div>
            </div>}
          </div>}
          {giroSourceMode !== 'none' && <details className="am-sepa-preview">
            <summary>Überweisungsträger mit GiroCode ansehen</summary>
            <div className="am-sepa-preview-sheet" aria-label="SEPA-Überweisungsträger-Vorschau nach Kundenvorlage">
              <div className="am-sepa-original" role="img" aria-label={'Original-Überweisungsträger mit ausgefüllten Zahlungsdaten für Datensatz ' + (preview+1)}>
                <img className="am-sepa-template-image" src={sepaOriginalTemplate} alt="" draggable={false}/>
                <span className="am-sepa-fill am-sepa-recipient">{paymentValue('recipient')}</span>
                <span className="am-sepa-fill am-sepa-iban">{paymentValue('iban')}</span>
                <span className="am-sepa-fill am-sepa-bic">{paymentValue('bic')}</span>
                <span className="am-sepa-fill am-sepa-amount">{paymentValue('amount') || ''}</span>
                {qrPreviewUrl && <img className="am-sepa-qr-overlay" src={qrPreviewUrl} alt="GiroCode für den angezeigten Datensatz" />}
              </div>
            </div>
            <p className="am-sepa-preview-disclaimer">Layoutvorschau anhand deiner Vorlage. Kein normgeprüfter Überweisungsvordruck; Produktions-QRs werden separat rückgelesen.</p>
          </details>}
        </div>}
      </div>
      <div className="am-surface" style={{marginTop:18,padding:20,display:'grid',gap:12}}>
        <strong>Auftrag fertig eingestellt?</strong>
        
        <button type="button" className="primary" onClick={()=>setStep(4)}>Automatisch prüfen &amp; zur Produktionsfreigabe →</button>
      </div>
      </div><aside className="am-desktop-sidebar" aria-label="Datensatzvorschau">
      <div className="preview-heading"><div><div className="eyebrow">VORSCHAU</div><h3>Deine Datensätze</h3></div><span className="preview-count">{sorted.length ? preview + 1 : 0} / {sorted.length}</span></div>
      {selected && <div className="address-card"><div className="address-card-top"><div className="avatar">{person ? person.trim().charAt(0).toUpperCase() : '#'}</div><div className="address-person"><strong>{person || 'Datensatz ' + (preview + 1)}</strong><span>{address}{postal ? ' · ' + postal : ''}</span></div></div><div className="address-card-bottom"><span>{selected.cells[fieldByNames(headers, /^(datensatz_id|id)$/i)] || 'Datensatz ' + (preview + 1)}</span><button onClick={() => setShowDetails(v => !v)}>{showDetails ? 'Details ausblenden' : 'Alle Daten ansehen'} {showDetails ? '⌃' : '⌄'}</button></div>{showDetails && <dl className="address-details">{headers.map(h => <React.Fragment key={h}><dt>{h}</dt><dd>{selected.cells[h] || '—'}</dd></React.Fragment>)}</dl>}</div>}
      <div className="preview-controls"><button disabled={preview <= 0} onClick={() => { setPreview(v => v - 1); setShowDetails(false); }}>← Vorheriger</button><button disabled={preview >= sorted.length - 1} onClick={() => { setPreview(v => v + 1); setShowDetails(false); }}>Nächster →</button></div>
      </aside></div>
    </section>}
    {step === 4 && <section className="am-panel am-export-panel"><div className="eyebrow">SCHRITT 05 · EXPORT</div><h2>Deine Datei ist vorbereitet.</h2><p>Alle Prüfungen laufen automatisch. Sobald die Freigabe erfolgreich ist, kannst du das Produktionspaket herunterladen.</p>
      <div className="am-surface export-card">
        <div className="export-card-head"><div className="export-file-icon" aria-hidden="true">TXT</div><div className="export-file-name"><strong>Variablen.txt</strong><span>Tab-getrennte Textdatei · UTF-16 LE</span></div><span className="soft-tag">InDesign</span></div>
        
        <div className="live-dashboard"><div className="live-heading"><strong>Live-Integritätsprüfung</strong>{sourceCrossCheckReady && independentReady && <span>Alle {rows.length.toLocaleString("de-DE")} Datensätze mit beiden Lesern abgeglichen</span>}</div><div className={'live-status ' + (exportApproved ? 'ready' : 'blocked')} role="status"><span aria-hidden="true">{exportApproved ? '✓' : '!'}</span>{exportApproved ? 'Export freigegeben' : 'Export gesperrt'}</div><div className="live-grid"><div><small>Datensätze</small><strong>{sorted.length} / {rows.length}</strong></div><div><small>Feldabweichungen</small><strong>{exportAudit && originalFileAudit ? '0' : 'Nicht ermittelt'}</strong></div><div><small>Feldwerte geprüft</small><strong>{sourceCrossCheckReady && independentReady && exportAudit && originalFileAudit ? sourceCrossCheck.result.fieldCount.toLocaleString('de-DE') : '—'}</strong></div><div><small>Eindeutige IDs</small><strong>{new Set(sorted.map(r => r.id)).size} / {rows.length}</strong></div></div></div>{!reportReady && <div className="status bad" style={{marginTop:16}}>
          <strong>Warum ist der Export gesperrt?</strong>
          {separatorIssues.length > 0 && <p>{separatorIssues.length.toLocaleString('de-DE')} problematische Feldwerte in den für InDesign vorgesehenen Spalten. {excludedEpc ? 'Die mehrzeilige GiroCode-Spalte ist bereits ausgenommen.' : ''}</p>}
          {sortBlocked && <p>Mindestens ein Sortierkriterium, eindeutige Kriterien und eine gültige Hausnummernspalte bei Paritätssortierung sind erforderlich.</p>}
          {!separatorIssues.length && !sortBlocked && !exportBytes && <p>Die TXT-Ausgabe konnte nicht erstellt werden. Bitte Spaltennamen und Feldwerte prüfen.</p>}
          {!!exportBytes && !exportAudit && <p>Der Abgleich der Exportdaten mit dem Import ist fehlgeschlagen.</p>}
          {!!exportBytes && exportAudit && !originalFileAudit && <p>Der Abgleich mit der Originaldatei ist fehlgeschlagen.</p>}
          {!!exportBytes && originalFileAudit && !sourceCrossCheckReady && sourceCrossCheckReason && <p>Vollständiger Zweitleser-Vergleich gesperrt. {sourceCrossCheckReason}</p>}
           {!!exportBytes && originalFileAudit && sourceCrossCheckReady && !independentReady && independentAuditReason && <p>Unabhängige Export-Rücklesung gesperrt. {independentAuditReason}</p>}
          {separatorIssues.length > 0 && <button type="button" className="sort-edit" onClick={() => setShowSeparatorDetails(v => !v)}>{showSeparatorDetails ? 'Betroffene Felder ausblenden' : 'Betroffene Felder anzeigen'}</button>}
          {showSeparatorDetails && separatorIssues.length > 0 && <div className="separator-issue-list">{separatorIssues.slice(0,25).map(issue => <div className="separator-issue" key={issue.id + ':' + issue.field}><strong>Excel-Zeile {issue.sourceRow} · {issue.field}</strong><span>{issue.types.join(' und ')}</span><pre>{issue.before}</pre></div>)}{separatorIssues.length > 25 && <p>Weitere {separatorIssues.length - 25} Einträge vorhanden. Keine automatische Änderung.</p>}</div>}
        </div>}
        <div className="audit-compact" aria-label="Sicherheitsprüfungen">
          {[
            {name:'Datensatzzuordnung',passed:valid},
            {name:'Sortierung und Exportformat',passed:sortingVerified && !unsafe && !sortBlocked && !!exportBytes},
            {name:'Exportdaten abgeglichen',passed:exportAudit},
            {name:'Originaldatei abgeglichen',passed:originalFileAudit},
            {name:'Originaldatei mit beiden Lesern vollständig verglichen',passed:sourceCrossCheckReady},
            {name:'Unabhängige Excel-Rücklesung',passed:independentReady}
          ].map(check => <div className="audit-compact-row" key={check.name}><span className={'export-check-icon ' + (check.passed ? 'ok' : 'error')}>{check.passed ? '✓' : '!'}</span><strong>{check.name}</strong><span className="audit-compact-result">{check.passed ? 'Bestanden' : 'Nicht bestanden'}</span></div>)}
        </div>
        <div className="export-sort-label">Gewählte Sortierung</div><div className="export-sort-text">{summary || 'Originalreihenfolge'}</div>
      </div>
      <div className="am-surface" style={{marginTop:24,padding:22}}>
        <strong>Produktionsfreigabe</strong>
        
        <button type="button" className="primary" disabled={!packageReady} onClick={() => void downloadProductionPackage()}>{packageBusy ? 'Paket wird geprüft und erstellt …' : 'Produktionspaket (.zip) herunterladen ↓'}</button>
        {packageMessage && <p role="status" className="note">{packageMessage}</p>}
        {readbackResult?.passed && <p className="note">✓ Rückleseprüfung bestanden: {readbackResult.checked} von {readbackResult.total} erzeugten PNGs mit dem jeweiligen EPC-Inhalt abgeglichen.</p>}
        {packageMessage.startsWith('Produktionspaket erstellt:') && <p className="note">✓ Briefnummern 1–{rows.length}, Reihenfolge, Datensatz-IDs und ZIP-Dateien geprüft.</p>}
        
        {packageReady && epcColumn && !includePaymentPackage && <p className="note">Zahlungsdatei und QR-Bilder wurden ausgelassen, weil ihre Prüfung nicht vollständig bestanden ist. Die geprüfte Variablen.txt bleibt verfügbar.</p>}
      </div>
      <div className="am-surface" style={{marginTop:24,padding:22}}>
        <strong>InDesign · Wiederkehrende Aufträge (Windows &amp; Mac)</strong>
        <p>1. Auftrag als .amp speichern. 2. Beim nächsten Mal Auftrag öffnen und neue Excel-Datei importieren. 3. Nach erfolgreicher Prüfung ZIP-Paket herunterladen und entpacken. 4. Entpackte Variablen.txt in InDesign verwenden und Vorlage öffnen und das JSX-Skript ausführen.</p>
        <p>Das Skript fragt die geprüfte TXT-Datei ab, kontrolliert Feldanzahl und eindeutige Datensatz-IDs und startet die InDesign-Datenzusammenführung. Die Vorlage wird nicht überschrieben.</p>
        <a className="primary" href={'./AdressManager_InDesign.jsx'} download="AdressManager_InDesign.jsx">InDesign-Skript herunterladen ↓</a>
        <p className="note">InDesign: Fenster → Hilfsprogramme → Skripte. Das JSX-Skript im Benutzer-Skriptordner ablegen und per Doppelklick starten. Vor der Ausgabe das neue zusammengeführte Dokument visuell prüfen. Keine direkte Browser-Steuerung von InDesign.</p>
      </div>
      <div className="am-surface" style={{marginTop:24,padding:22}} aria-label="GiroCode-Vorprüfung">{giroSourceMode === 'none' && <label style={{display:'flex',gap:10,alignItems:'center'}}><input type="checkbox" checked={noGiroConfirmed} onChange={e=>setNoGiroConfirmed(e.target.checked)}/> Dieses Mailing benötigt keine GiroCodes. Das Produktionspaket enthält keine QR-Bilder.</label>}
        <strong>GiroCode-Vorprüfung · vor PNG-Erzeugung</strong>
        <p>{giroSourceMode === 'none' ? 'GiroCodes deaktiviert – ausdrückliche Bestätigung vor Export erforderlich.' : qrValidation.valid ? '✓ Alle ' + giroCodePreflight.total + ' GiroCodes strukturell geprüft. PNG-Erzeugung freigegeben, sofern auch die Zahlungsdatenprüfung bestanden ist.' : '✕ ' + giroCodePreflight.invalid + ' von ' + giroCodePreflight.total + ' GiroCodes ungültig. Produktionspaket mit GiroCodes gesperrt.'}</p>
        {giroSourceMode === 'existing' && epcProposals.length > 0 && <p>{new Set(epcProposals.map(p => p.rowId)).size} Datensätze mit ausschließlich technischen EPC-Formatbereinigungen in der QR-Ausgabe. Keine Änderung an Originaldaten oder Zahlungsinhalten; Vorher/Nachher im Produktionspaket.</p>}
        {invalidGiroSources.length > 0 && <div className="status bad" role="alert"><strong>Fehler in den zugeordneten GiroCode-Daten</strong><ul>{invalidGiroSources.slice(0,50).map(item=><li key={item.id}>{item.id} / Excel-Zeile {item.sourceRow}: {item.error}</li>)}</ul></div>}
        {giroCodePreflight.invalid > 0 && <div className="status bad" role="alert">
          <strong>Fehlerliste (erste 50 von {giroCodePreflight.invalid})</strong>
          <ul>{giroCodePreflight.issues.slice(0,50).map(issue => <li key={issue.rowId + ':' + issue.sourceRow}>Datensatz {issue.rowId}, Excel-Zeile {issue.sourceRow}: {issue.reason}{issue.fixable ? ' – vorgeschlagene Korrektur kann diesen Fehler beheben' : ' – Quelldatei prüfen'}</li>)}</ul>
          {giroCodePreflight.invalid > 50 && <p>Weitere {giroCodePreflight.invalid - 50} Fehler sind vorhanden; kein Export ohne vollständige Bereinigung.</p>}
        </div>}
        <p className="note">Technische Prüfung nach EPC-Format: Kennung, Feldpositionen, Pflichtfelder, IBAN-Prüfziffer, optionale Felder und Zeichenlängen. Zusätzlich wird vor jeder PNG-Erzeugung die QR-Symbolgröße geprüft. Eine Prüfung mit einer echten Banking-App bleibt erforderlich.</p>
      </div>
      <div className="am-surface" style={{marginTop:24,padding:22}}><strong>Zahlungsdaten und GiroCode</strong><p>{epcProposals.length > 0 && epcProposals.length + ' technische EPC-Formatbereinigungen automatisch und ausschließlich im QR-Payload durchgeführt und protokolliert. '}{qrValidation.reason && qrValidation.reason + ' '}</p><p>Die geprüften Zahlungsdaten, QR-Bilder und Zuordnungsdateien werden im Produktionspaket bereitgestellt. Es gibt keine separaten ungeschützten Downloads.</p><p className="note">{giroSourceMode === 'none' ? (noGiroConfirmed ? 'Ohne GiroCodes ausdrücklich bestätigt; ZIP enthält ausschließlich freigegebene Variablendaten.' : 'Export gesperrt, bis du ausdrücklich bestätigst, dass dieses Mailing keine GiroCodes benötigt.') : (includePaymentPackage ? '✓ Zahlungsdaten, EPC-Struktur und Zuordnungen geprüft. QR-Bilder und Zahlungsdateien werden beigefügt.' : 'Export gesperrt: Zahlungsdaten oder GiroCode-Struktur nicht vollständig geprüft.')}</p></div>
      <div className="audit-report"><div><strong>Prüfprotokoll</strong><span>Prüfergebnisse, Datensatzanzahlen und Sortierung – ohne persönliche Kundendaten.</span></div><button type="button" onClick={downloadReport}>Prüfprotokoll herunterladen ↓</button></div>
      
    </section>}
    {error && <div className="status bad">{error}</div>}
    <footer className="am-footer"><span><span className="trust-icon">✓</span> Originaldaten geschützt</span><div><button disabled={step === 0} onClick={() => setStep(Math.max(0, step - 1))}>Zurück</button><button className="primary" disabled={step === 4 || !rows.length} onClick={() => setStep(Math.min(4, step + 1))}>Weiter →</button></div></footer>
  </main>;
}
let workspace: ReturnType<typeof createRoot> | undefined;
void startProtectedWorkspace(()=>{workspace=createRoot(document.getElementById('root')!);workspace.render(<App />)},()=>{workspace?.unmount();workspace=undefined});
