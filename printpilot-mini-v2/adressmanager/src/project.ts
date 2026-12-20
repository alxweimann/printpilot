export type ProjectProfile = {
  format: 'adressmanager-project';
  version: 1;
  projectId: string;
  title: string;
  headers: string[];
  sortRules: { id: number; field: string; direction: 'asc' | 'desc' }[];
  paymentMapping: Record<'recipient' | 'iban' | 'bic' | 'amount' | 'purpose' | 'reference', string>;
  epcColumn: string;
  giroSourceMode?: 'none' | 'existing' | 'generate';
  exportFileName: 'Variablen.txt';
  /** Optional for backwards-compatible saved projects. Explicit operator choice. */
  houseNumberColumn?: string;
  houseNumberMode?: 'standard' | 'odd_even' | 'even_odd';
  streetColumn?: string;
};
export function parseProject(raw: string): ProjectProfile {
  if (raw.length > 100000) throw new Error('Projektdatei zu groß.');
  const d: unknown = JSON.parse(raw);
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Ungültige Projektdatei.');
  const p = d as ProjectProfile;
  if (p.format !== 'adressmanager-project' || p.version !== 1 || p.exportFileName !== 'Variablen.txt') throw new Error('Unbekanntes Projektformat.');
  const allowed = ['format','version','projectId','title','headers','sortRules','paymentMapping','epcColumn','giroSourceMode','exportFileName','houseNumberColumn','houseNumberMode','streetColumn'];
  if (Object.keys(p).some(k => !allowed.includes(k))) throw new Error('Projektdatei enthält unerlaubte Felder.');
  if (typeof p.title !== 'string' || !p.title.trim() || p.title.length > 200 || /[\u0000-\u001f]/.test(p.title) || typeof p.projectId !== 'string' || !p.projectId.trim() || p.projectId.length > 200 || /[\u0000-\u001f]/.test(p.projectId)) throw new Error('Ungültige Projektkennung.');
  if (!Array.isArray(p.headers) || !p.headers.length || p.headers.length > 500 || !p.headers.every(h => typeof h === 'string' && h.length > 0 && h.length < 201 && !/[\t\r\n]/.test(h)) || new Set(p.headers).size !== p.headers.length) throw new Error('Ungültiges Feldschema.');
  if (!Array.isArray(p.sortRules) || p.sortRules.length > 10 || !p.sortRules.every(r => Number.isSafeInteger(r.id) && typeof r.field === 'string' && (r.direction === 'asc' || r.direction === 'desc') && (p.headers.includes(r.field) || r.field === '__parity' || r.field === '__street_name'))) throw new Error('Ungültige Sortierung.');
  const keys = ['recipient','iban','bic','amount','purpose','reference'];
  if (!p.paymentMapping || typeof p.paymentMapping !== 'object' || Array.isArray(p.paymentMapping) || Object.keys(p.paymentMapping).length !== keys.length || Object.keys(p.paymentMapping).some(k => !keys.includes(k)) || !Object.values(p.paymentMapping).every(v => typeof v === 'string' && (!v || p.headers.includes(v)))) throw new Error('Ungültige Zahlungsfeldzuordnung.');
  if (typeof p.epcColumn !== 'string' || (p.epcColumn !== '' && !p.headers.includes(p.epcColumn))) throw new Error('Ungültige GiroCode-Zuordnung.');
  if (p.giroSourceMode !== undefined && !['none','existing','generate'].includes(p.giroSourceMode)) throw new Error('Ungültiger GiroCode-Modus.');
  if (p.streetColumn !== undefined && (typeof p.streetColumn !== 'string' || (p.streetColumn !== '' && !p.headers.includes(p.streetColumn)))) throw new Error('Ungültige Straßenspalte.');
  if (p.houseNumberColumn !== undefined && (typeof p.houseNumberColumn !== 'string' || (p.houseNumberColumn !== '' && !p.headers.includes(p.houseNumberColumn)))) throw new Error('Ungültige Hausnummernspalte.');
  if (p.houseNumberMode !== undefined && p.houseNumberMode !== 'standard' && p.houseNumberMode !== 'odd_even' && p.houseNumberMode !== 'even_odd') throw new Error('Ungültiger Hausnummern-Sortiermodus.');
  if ((p.houseNumberMode === 'odd_even' || p.houseNumberMode === 'even_odd') && !p.houseNumberColumn && !p.sortRules.some(rule => rule.field === '__parity')) throw new Error('Hausnummernspalte für gerade/ungerade fehlt.');
  return p;
}
export function matchProjectHeaders(project: ProjectProfile, incoming: string[]) {
  const missing = project.headers.filter(h => !incoming.includes(h));
  const added = incoming.filter(h => !project.headers.includes(h));
  return { compatible: missing.length === 0 && added.length === 0 && incoming.length === project.headers.length, missing, added };
}
export function serializeProject(project: ProjectProfile): string {
  return JSON.stringify(parseProject(JSON.stringify(project)), null, 2);
}

/** Clone only the whitelisted configuration; never duplicate production data. */
export function duplicateProject(profile: ProjectProfile, projectId: string, title: string): ProjectProfile {
  return parseProject(JSON.stringify({ ...profile, projectId, title }));
}
export function renameProject(profile: ProjectProfile, title: string): ProjectProfile {
  return parseProject(JSON.stringify({ ...profile, title }));
}
export function projectSettingsEqual(a: ProjectProfile, b: ProjectProfile): boolean {
  const settings = (p: ProjectProfile) => JSON.stringify({
    title: p.title, headers: p.headers, sortRules: p.sortRules,
    paymentMapping: p.paymentMapping, epcColumn: p.epcColumn, giroSourceMode:p.giroSourceMode || 'none',
    houseNumberColumn: p.houseNumberColumn || '', houseNumberMode: p.houseNumberMode || 'standard', streetColumn: p.streetColumn || ''
  });
  return settings(a) === settings(b);
}
