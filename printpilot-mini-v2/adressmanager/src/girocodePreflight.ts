import { approvedEpcPayload, proposeEpcCorrections, validateEpcQr } from './epcCorrection';

export type GiroCodeRecord = { id: string; sourceRow: number; epc: string };
export type GiroCodeIssue = { rowId: string; sourceRow: number; reason: string; fixable: boolean };
export type GiroCodePreflight = {
  total: number;
  valid: number;
  invalid: number;
  proposedChanges: number;
  affectedRecords: number;
  issues: GiroCodeIssue[];
};

/**
 * Runs before image creation. No customer data is changed and no normalization is silent.
 * Tests the *exact* payload that will be passed to the PNG encoder, not just a preview.
 */
export function checkGiroCodes(records: GiroCodeRecord[], correctionsApproved: boolean): GiroCodePreflight {
  const issues: GiroCodeIssue[] = [];
  const seen = new Set<string>();
  let proposedChanges = 0;
  let affectedRecords = 0;
  for (const record of records) {
    const proposals = proposeEpcCorrections(record.epc);
    proposedChanges += proposals.length;
    if (proposals.length) affectedRecords++;
    if (!record.id || seen.has(record.id) || !Number.isSafeInteger(record.sourceRow) || record.sourceRow < 2) {
      issues.push({ rowId: record.id, sourceRow: record.sourceRow, reason: 'Ungültige oder doppelte Datensatz-ID/Quellzeile', fixable: false });
      continue;
    }
    seen.add(record.id);
    const payload = approvedEpcPayload(record.epc, correctionsApproved);
    const problem = validateEpcQr(payload);
    if (problem) {
      issues.push({
        rowId: record.id,
        sourceRow: record.sourceRow,
        reason: problem,
        fixable: proposals.length > 0 && validateEpcQr(approvedEpcPayload(record.epc, true)) === null
      });
    }
  }
  return {
    total: records.length,
    valid: records.length - issues.length,
    invalid: issues.length,
    proposedChanges,
    affectedRecords,
    issues
  };
}
