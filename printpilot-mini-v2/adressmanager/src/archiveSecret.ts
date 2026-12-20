export function archiveCode(filename: string): string {
  const match = /^(.+)_([0-9]{2})-([0-9]{2})-([0-9]{4})[.]amenc$/i.exec(filename);
  if (!match) throw new Error('Ungültiger Archivdateiname.');
  const stem = match[1], day = Number(match[2]), month = Number(match[3]), year = Number(match[4]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) throw new Error('Ungültiges Datum.');
  const letters = [...stem].filter(c => /[a-zA-Z]/.test(c));
  if (!letters.length) throw new Error('Dateiname benötigt Buchstaben.');
  const dateDigits = match[2] + match[3] + match[4];
  const groups = [0, 2, 4, 6].map(index => Number(dateDigits[index]) + Number(dateDigits[index + 1]));
  return letters[0] + letters[letters.length - 1] + groups.join('');
}
export function archiveSecret(master: string, filename: string): string {
  if (master.length < 12) throw new Error('Hauptpasswort zu kurz.');
  return 'AM-V2:' + master.length + ':' + master + ':' + archiveCode(filename);
}
