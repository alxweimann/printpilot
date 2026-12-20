export type PaymentField = 'recipient' | 'iban' | 'bic' | 'amount' | 'purpose' | 'reference';
export const paymentFields: { key: PaymentField; label: string }[] = [
  { key: 'recipient', label: 'Empfänger' },
  { key: 'iban', label: 'IBAN' },
  { key: 'bic', label: 'BIC' },
  { key: 'amount', label: 'Betrag' },
  { key: 'purpose', label: 'Verwendungszweck' },
  { key: 'reference', label: 'Referenz' }
];
export type PaymentMapping = Record<PaymentField, string>;
export function initialPaymentMapping(headers: string[]): PaymentMapping {
  const match = (pattern: RegExp) => headers.find(h => pattern.test(h.trim())) || '';
  return {
    recipient: match(/^(empfänger|zahlungsempfänger|begünstigter)$/i),
    iban: match(/^iban$/i),
    bic: match(/^(bic|swift)$/i),
    amount: match(/^betrag$/i),
    purpose: match(/^(verwendungszweck|zweck)$/i),
    reference: match(/^referenz$/i)
  };
}
export function parseEpc(value: string): Partial<Record<PaymentField, string>> | null {
  // EPC069-12: retain empty positional fields; never collapse or rewrite the source payload.
  const lines = value.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').map(line => line.trim());
  if (lines.length < 7 || lines[0] !== 'BCD' || !['001', '002'].includes(lines[1]) || lines[3] !== 'SCT') return null;
  const iban = lines[6] || '';
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return null;
  const amount = lines[7] || '';
  const structuredReference = lines[9] || '';
  const unstructuredPurpose = lines[10] || '';
  return {
    bic: lines[4] || '',
    recipient: lines[5] || '',
    iban,
    amount: /^EUR(?:[0-9]+(?:\.[0-9]{1,2})?)?$/.test(amount) ? amount.slice(3) : '',
    reference: structuredReference,
    purpose: unstructuredPurpose || structuredReference
  };
}
