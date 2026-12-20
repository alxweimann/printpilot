/** Add an InDesign image column to an already independently verified UTF-16LE merge file.
 * Image paths are relative to Variablen.txt. Source records are never modified.
 */
export function attachGirocodeImages(
  originalBytes: Uint8Array,
  sortedIds: string[],
  pngPaths: string[]
): Uint8Array {
  if (originalBytes.length < 4 || originalBytes.length % 2 || originalBytes[0] !== 255 || originalBytes[1] !== 254) {
    throw new Error('Variablen.txt besitzt keine gültige UTF-16LE-BOM.');
  }
  if (!sortedIds.length || sortedIds.length !== pngPaths.length || new Set(sortedIds).size !== sortedIds.length) {
    throw new Error('GiroCode-Bildzuordnung ist unvollständig oder enthält doppelte Datensätze.');
  }
  const decoded = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true }).decode(originalBytes);
  if (!decoded.startsWith('\uFEFF')) throw new Error('UTF-16LE-Datenquelle ohne BOM.');
  const rows = decoded.slice(1).split('\r\n').map(line => line.split('\t'));
  if (rows.length !== sortedIds.length + 1 || !rows[0].length ||
      !['AM_Datensatz_ID', 'AM_Interne_Datensatz_ID'].includes(rows[0][0]) ||
      rows[0].includes('@GiroCode') ||
      rows.some(row => row.length !== rows[0].length)) {
    throw new Error('Datenquelle hat unzulässige Felder oder widersprüchliche Datensatzanzahlen.');
  }
  const paths = new Set<string>();
  const output = [ [...rows[0], '@GiroCode'] ];
  for (let i = 0; i < sortedIds.length; i++) {
    const id = sortedIds[i];
    const path = pngPaths[i];
    if (!/^R[0-9]{6,}$/.test(id) || rows[i + 1][0] !== id || path !== 'QR/' + id + '.png' ||
        paths.has(path) || /[\t\r\n]/.test(path)) {
      throw new Error('GiroCode-Bildpfad passt nicht zum Datensatz ' + (i + 1) + '.');
    }
    paths.add(path);
    output.push([...rows[i + 1], path]);
  }
  const merged = '\uFEFF' + output.map(row => row.join('\t')).join('\r\n');
  const encoded = new Uint8Array(merged.length * 2);
  for (let i = 0; i < merged.length; i++) {
    const c = merged.charCodeAt(i);
    encoded[i * 2] = c & 255;
    encoded[i * 2 + 1] = c >>> 8;
  }
  const verify = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true }).decode(encoded);
  const reread = verify.slice(1).split('\r\n').map(line => line.split('\t'));
  if (reread.length !== output.length || reread.some((row, i) => JSON.stringify(row) !== JSON.stringify(output[i]))) {
    throw new Error('GiroCode-Bildverknüpfung hat die Exportprüfung nicht bestanden.');
  }
  return encoded;
}
