/** Safe, human-readable local export filename. Date is local calendar date. */
export function makeArchiveFilename(source: string, date: Date): string {
  const stem = source.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().replace(/[. ]+$/g, '').slice(0, 120) || 'AdressManager';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return stem + '_' + day + '-' + month + '-' + date.getFullYear() + '.amenc';
}
