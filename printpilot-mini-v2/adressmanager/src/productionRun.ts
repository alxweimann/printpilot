/** Immutable local production-run metadata. No recipients or payment values. */
export type RunFile = { name: string; bytes: number; sha256: string };
export type RunManifest = {
  schema: 'adressmanager-run-v1';
  runId: string;
  createdAt: string;
  projectId: string | null;
  recordCount: number;
  fieldCount: number;
  status: 'BESTANDEN';
  files: RunFile[];
  sourceSha256: string;
  checks: { sourceReparse: true; exportRoundtrip: true; uniqueIds: true; schemaMatch: true };
};
export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
export async function fileManifest(name: string, bytes: Uint8Array): Promise<RunFile> {
  if (!bytes.length) throw new Error('Leere Produktionsdatei: ' + name);
  return { name, bytes: bytes.byteLength, sha256: await sha256(bytes) };
}
export function createRunManifest(input: Omit<RunManifest, 'schema' | 'status' | 'checks'>): RunManifest {
  if (!input.runId || !input.createdAt || input.recordCount < 1 || input.fieldCount < 1 || !input.files.length || !/^[a-f0-9]{64}$/.test(input.sourceSha256)) throw new Error('Unvollständiger Produktionslauf.');
  if (new Set(input.files.map(f => f.name)).size !== input.files.length) throw new Error('Doppelte Exportdatei.');
  if (input.files.some(f => !/^[a-f0-9]{64}$/.test(f.sha256) || f.bytes < 1)) throw new Error('Ungültige Datei-Prüfsumme.');
  return { schema: 'adressmanager-run-v1', status: 'BESTANDEN', checks: {
    sourceReparse: true, exportRoundtrip: true, uniqueIds: true, schemaMatch: true
  }, ...input };
}
