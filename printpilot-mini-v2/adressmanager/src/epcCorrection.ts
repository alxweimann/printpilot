/** No original customer EPC content is ever mutated: all corrections require explicit approval. */
export type EpcCorrection = { before: string; after: string; changed: boolean; code: string; line: number };

export function proposeEpcServiceCorrection(raw: string): EpcCorrection | null {
  const lines = raw.split(/\r\n|\n|\r/);
  if (lines.length < 7 || lines[0] !== 'BCD' || !['001', '002'].includes(lines[1]) || !['1', '2'].includes(lines[2])) return null;
  const before = lines[3];
  if (!/^SCT +$/.test(before)) return null;
  return { before, after: 'SCT', changed: true, code: 'epc_service_trailing_space', line: 4 };
}

/** Only fields 8–10 (amount, purpose, structured reference) may have whitespace-only placeholders replaced by empty elements. */
export function proposeEpcOptionalWhitespaceCorrections(raw: string): EpcCorrection[] {
  const lines = raw.split(/\r\n|\n|\r/);
  if (lines.length < 7 || lines.length > 12 || lines[0] !== 'BCD' ||
      !['001', '002'].includes(lines[1]) || !['1', '2'].includes(lines[2]) ||
      !/^SCT *$/.test(lines[3])) return [];
  return [7, 8, 9].filter(index => index < lines.length && /^[ \t]+$/.test(lines[index]))
    .map(index => ({ before: lines[index], after: '', changed: true,
      code: 'epc_optional_whitespace_only', line: index + 1 }));
}
export function proposeEpcCorrections(raw: string): EpcCorrection[] {
  const service = proposeEpcServiceCorrection(raw);
  return [...(service ? [service] : []), ...proposeEpcOptionalWhitespaceCorrections(raw)];
}
export function approvedEpcPayload(raw: string, approved: boolean): string {
  if (!approved) return raw;
  const proposals = proposeEpcCorrections(raw);
  if (!proposals.length) return raw;
  // Preserve the exact original line separator bytes for every unchanged field.
  const parts = raw.split(/(\r\n|\n|\r)/);
  for (const proposal of proposals) {
    const position = (proposal.line - 1) * 2;
    if (parts[position] !== proposal.before) throw new Error('EPC-Korrekturvorschlag nicht mehr konsistent.');
    parts[position] = proposal.after;
  }
  return parts.join('');
}
function ibanCheck(iban: string): boolean {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of moved) {
    const value = char >= 'A' && char <= 'Z' ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of value) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}
export function validateEpcQr(raw: string): string | null {
  const lines = raw.replace(/\r\n?|\n/g, '\n').split('\n');
  if (lines.length < 7 || lines.length > 12) return 'Zeilenanzahl';
  if (lines[0] !== 'BCD' || !['001', '002'].includes(lines[1]) || lines[2] !== '1' || lines[3] !== 'SCT') return 'EPC-Steuerfelder';
  if (lines[1] === '001' && !/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(lines[4])) return 'BIC-Format';
  if (!lines[5] || lines[5].trim() !== lines[5] || lines[5].length > 70) return 'Empfängername';
  if (!ibanCheck(lines[6])) return 'IBAN-Prüfziffer oder Format';
  const [amount = '', purpose = '', structured = '', unstructured = '', info = ''] = lines.slice(7);
  if (amount && !/^EUR(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,2})?$/.test(amount)) return 'Betrag oder Leerzeichen in optionalem Betragsfeld';
  if (amount && Number(amount.slice(3)) < 0.01) return 'Betrag';
  if (purpose && !/^[A-Z0-9]{1,4}$/.test(purpose)) return 'Zweckcode oder Leerzeichen im optionalen Feld';
  if (structured && (structured.trim() !== structured || structured.length > 35)) return 'Strukturierte Referenz oder Leerzeichen im optionalen Feld';
  if (unstructured && unstructured.length > 140) return 'Verwendungszweck zu lang';
  if (structured && unstructured) return 'Strukturierte Referenz und Verwendungszweck zugleich';
  if (info && info.length > 70) return 'Zahlerhinweis zu lang';
  if (new TextEncoder().encode(raw).length > 331) return 'EPC-Datenlänge';
  return null;
}


/**
 * The customer source is immutable. Only strictly positional EPC formatting
 * placeholders are transformed in the separate QR payload. Every change must
 * be logged by the caller. Missing/ambiguous payment content is never repaired.
 * Reject transformations unless their resulting payload validates.
 */
export function formatEpcForQr(raw: string): string {
  const proposals = proposeEpcCorrections(raw);
  if (!proposals.length) return raw;
  const candidate = approvedEpcPayload(raw, true);
  if (validateEpcQr(candidate) !== null) return raw;
  // Guard against future expansion of correction rules into payment fields.
  const before = raw.split(/\r\n|\r|\n/);
  const after = candidate.split(/\r\n|\r|\n/);
  const allowed = new Set([3, 7, 8, 9]); // 0-based service + optional empty technical slots
  if (before.length !== after.length || before.some((value,i) => value !== after[i] && !allowed.has(i))) return raw;
  if (before[5] !== after[5] || before[6] !== after[6] || before[10] !== after[10]) return raw;
  return candidate;
}
