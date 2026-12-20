import { validateEpcQr } from './epcCorrection';
import type { PaymentField, PaymentMapping } from './payment';

export type GiroSourceMode = 'none' | 'existing' | 'generate';
export type PaymentCells = Record<string,string>;
export type GiroResult = { payload: string; error: string | null };

/** A pre-existing EPC must not be inferred from a column name or silently modified. */
export function resolveGiroPayload(
  cells: PaymentCells,
  mode: GiroSourceMode,
  epcColumn: string,
  mapping: PaymentMapping,
  correctionsApproved: boolean,
  correctExisting: (raw:string, approved:boolean)=>string
): GiroResult {
  if (mode === 'none') return {payload:'',error:null};
  if (mode === 'existing') {
    if (!epcColumn) return {payload:'',error:'Keine EPC-Quellspalte ausgewählt.'};
    const payload=correctExisting(cells[epcColumn] ?? '',correctionsApproved);
    return {payload,error:validateEpcQr(payload)};
  }
  const fields={} as Record<PaymentField,string>;
  const names:PaymentField[]=['recipient','iban','bic','amount','purpose','reference'];
  for(const key of names) fields[key]=mapping[key] ? (cells[mapping[key]] ?? '') : '';
  for(const key of ['recipient','iban'] as const) {
    if (!mapping[key]) return {payload:'',error:'Pflichtfeld '+key+' nicht zugeordnet.'};
  }
  const recipient=fields.recipient;
  const iban=fields.iban;
  const bic=fields.bic;
  const amount=fields.amount;
  if (fields.purpose && fields.reference && fields.purpose !== fields.reference)
    return {payload:'',error:'Verwendungszweck und Referenz enthalten unterschiedliche Werte. Bitte entscheiden, welcher Wert im GiroCode stehen soll.'};
  const purpose=fields.purpose || fields.reference;
  if (Object.values(fields).some(v=>/[\r\n\t]/u.test(v))) return {payload:'',error:'Zeilenumbruch oder Tabulator in Zahlungsdaten.'};
  if (recipient !== recipient.trim() || iban !== iban.trim() || bic !== bic.trim() ||
      amount !== amount.trim() || purpose !== purpose.trim()) return {payload:'',error:'Leerzeichen am Rand eines Zahlungsfelds – Quellwert bitte prüfen.'};
  // A supplied payment amount must be unambiguous, never reinterpret decimal separators.
  if (amount && !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/u.test(amount)) return {payload:'',error:'Betrag muss als EUR-Zahl mit Punkt als Dezimaltrennzeichen vorliegen (z. B. 12.50).'};
  const payload=['BCD','002','1','SCT',bic,recipient,iban,amount ? 'EUR'+amount : '','','',purpose].join('\n');
  return {payload,error:validateEpcQr(payload)};
}
