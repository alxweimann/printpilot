/** Non-mutating preflight for variable-data printing. Never rewrite customer records. */
export type AuditSeverity = 'error' | 'warning' | 'info';
export type AuditIssue = {
  id: string;
  rowId: string;
  sourceRow: number;
  field: string;
  severity: AuditSeverity;
  code: string;
  message: string;
  original: string;
  suggestion?: string;
};
export type AuditRow = { id: string; sourceRow: number; cells: Record<string, string> };
const invisible = /[\u200B-\u200D\u2060\uFEFF]/u;
const spaces = / {2,}/u;
const control = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u;
const paymentField = /^(girocode|epc|qr|zahlungsdaten)$/iu;
const postalField = /^(plz|postleitzahl|zip|postal\s*code)$/iu;
// Excel's standard spreadsheet error literals. Do not treat arbitrary text containing #REF! as an error.
const excelErrorValue = /^(?:#REF!|#DIV\/0!|#VALUE!|#N\/A|#NAME\?|#NUM!|#NULL!|#SPILL!|#CALC!|#FIELD!|#GETTING_DATA|#BLOCKED!|#UNKNOWN!|#CONNECT!|#BUSY!)$/iu;
const hasExcelError = (headers: string[], row: AuditRow) =>
  headers.some(field => excelErrorValue.test((row.cells[field] ?? '').trim()));
const nameField = /^(name|nachname|vorname|firma|adressierungzeile[1-7])$/iu;
export function auditRecords(headers: string[], rows: AuditRow[]): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const add = (row: AuditRow, field: string, code: string, severity: AuditSeverity, message: string, suggestion?: string) => {
    const original = row.cells[field] ?? '';
    issues.push({ id: row.id + ':' + field + ':' + code, rowId: row.id, sourceRow: row.sourceRow, field, code, severity, message, original, ...(suggestion === undefined || suggestion === original ? {} : { suggestion }) });
  };
  const seen = new Map<string, AuditRow>();
  for (const row of rows) {
    // Incomplete/invalid spreadsheet cells must never establish a true full-row duplicate.
    // Keep the original value untouched and report the Excel error in its own field.
    if (!hasExcelError(headers, row)) {
      const canonical = JSON.stringify(headers.map(h => row.cells[h] ?? ''));
      const previous = seen.get(canonical);
      if (previous) add(row, headers[0] || '', 'possible_duplicate', 'warning', 'Identischer vollständiger Datensatz wie Originalzeile ' + previous.sourceRow + '. Bitte prüfen.');
      else seen.set(canonical, row);
    }
    for (const field of headers) {
      const value = row.cells[field] ?? '';
      if (!value) continue;
      if (excelErrorValue.test(value.trim())) {
        add(row, field, 'excel_cell_error', /^dublette$/iu.test(field.trim()) ? 'warning' : 'error', 'Excel-Fehlerwert ' + value.trim() + ' in der Quelldatei. ' + (/^dublette$/iu.test(field.trim()) ? 'Technische Prüfspalte wird nicht nach InDesign exportiert; keine Dublette. ' : 'Export für dieses Feld gesperrt. ') + 'Bitte die Excel-Zelle prüfen. Originalwert unverändert.');
        continue;
      }
      // EPC payment payloads contain intentional line breaks. Do not propose normalizing them.
      const protectedPayload = paymentField.test(field);
      if (value.includes('\t')) add(row, field, 'tab', 'warning', 'Tabulator innerhalb eines Feldes erkannt.', protectedPayload ? undefined : value.replace(/\t/g, ' '));
      if (invisible.test(value)) add(row, field, 'invisible', 'warning', 'Unsichtbares Unicode-Zeichen erkannt.');
      if (control.test(value)) add(row, field, 'control', 'error', 'Unzulässiges Steuerzeichen erkannt.');
      if (!protectedPayload) {
        if (spaces.test(value)) add(row, field, 'double_space', 'info', 'Mehrfache Leerzeichen erkannt.', value.replace(/ {2,}/g, ' '));
        if (value !== value.trim()) add(row, field, 'edge_whitespace', 'info', 'Leerzeichen am Anfang oder Ende erkannt.', value.trim());
        if (/(?:\r\n|\r|\n){2,}/u.test(value)) add(row, field, 'multiple_line_breaks', 'warning', 'Doppelte oder mehrfache Zeilenumbrüche erkannt. Bitte Leerzeilen prüfen.');
        else if (/[\r\n]/u.test(value)) add(row, field, 'line_break', 'warning', 'Zeilenumbruch innerhalb eines Feldes erkannt; InDesign-Import prüfen.');
      }
      if (postalField.test(field) && !/^[A-Za-z0-9][A-Za-z0-9 \-]{1,14}$/u.test(value)) add(row, field, 'postal_format', 'warning', 'Auffälliges Postleitzahlformat.');
      if (nameField.test(field) && /^\s+$/u.test(value)) add(row, field, 'blank_name', 'warning', 'Namens- oder Adressfeld enthält nur Leerzeichen.');
    }
  }
  return issues;
}
