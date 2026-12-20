/** Add a 1-based printable mailing sequence to the verified, sorted InDesign source.
 * This is a generated output field. Customer source values never change.
 */
export function addMailingSequence(sourceBytes: Uint8Array, sortedIds: string[]): Uint8Array {
  if (sourceBytes.length < 4 || sourceBytes.length % 2 || sourceBytes[0] !== 255 || sourceBytes[1] !== 254) {
    throw new Error('Nummerierung: ungültige UTF-16LE-Datei.');
  }
  if (!sortedIds.length || sortedIds.some(id => !id || /[\t\r\n]/.test(id)) ||
      new Set(sortedIds).size !== sortedIds.length) {
    throw new Error('Nummerierung: ungültige oder doppelte Datensatz-IDs.');
  }
  const text = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true }).decode(sourceBytes);
  if (!text.startsWith('\uFEFF')) throw new Error('Nummerierung: BOM fehlt.');
  const grid = text.slice(1).split('\r\n').map(line => line.split('\t'));
  const headers = grid[0];
  if (grid.length !== sortedIds.length + 1 || headers.length < 2 ||
      !['AM_Datensatz_ID','AM_Interne_Datensatz_ID'].includes(headers[0]) ||
      headers.includes('AM_Nummerierung') || grid.some(line => line.length !== headers.length)) {
    throw new Error('Nummerierung: Datensätze oder Spalten stimmen nicht überein.');
  }
  const output = [[...headers, 'AM_Nummerierung']];
  for (let i = 0; i < sortedIds.length; i++) {
    if (grid[i + 1][0] !== sortedIds[i]) {
      throw new Error('Nummerierung: Datensatzreihenfolge stimmt nicht überein.');
    }
    output.push([...grid[i + 1], '*' + (i + 1) + '*']);
  }
  const serialized = '\uFEFF' + output.map(line => line.join('\t')).join('\r\n');
  const bytes = new Uint8Array(serialized.length * 2);
  for (let i = 0; i < serialized.length; i++) {
    const code = serialized.charCodeAt(i);
    bytes[i * 2] = code & 255;
    bytes[i * 2 + 1] = code >>> 8;
  }
  const decoded = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true }).decode(bytes);
  if (decoded !== serialized) throw new Error('Nummerierung: Ausgabedatei fehlerhaft.');
  return bytes;
}
