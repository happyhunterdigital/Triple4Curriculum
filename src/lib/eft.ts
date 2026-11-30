/**
 * First-party EFT banking details — an alternative to PayFast.
 *
 * These are public remittance instructions, not a payment processor: no third-party
 * script, widget or cookie is involved, so the consent banner does not gate them.
 * Proof of payment is uploaded to Firebase Storage by the learner and verified
 * by staff through the `verifyEftPayment` Cloud Function.
 *
 * Source: FNB confirmation letter for VESSELS OF GOLD (PTY) LTD, dated 2026-09-22.
 */

export const EFT_BANK_DETAILS = {
  accountHolder: 'VESSELS OF GOLD (PTY) LTD',
  registrationNumber: '2026/673904/07',
  bank: 'First National Bank (FNB)',
  bankLegalName: 'First National Bank, a division of First Rand Bank Limited',
  accountType: 'Gold Business Account',
  accountNumber: '6228839130',
  branchCode: '250655',
  branchName: 'FNB Remote Banking',
  swift: 'FIRNZAJJ',
} as const;

/**
 * A short, human-quotable payment reference. Derived from the Firebase uid so
 * admin can tie an anonymous bank deposit back to the registration without
 * publishing the full uid.
 */
export function eftReference(uid: string): string {
  const clean = String(uid ?? '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
  return `T4C-${clean || 'LEARNER'}`;
}

/** Plain-text remittance instructions (emails, reminders, copy-all button). */
export function eftDetailsText(reference?: string): string {
  const d = EFT_BANK_DETAILS;
  const lines = [
    'Pay by EFT / bank transfer to:',
    `Bank: ${d.bank}`,
    `Account holder: ${d.accountHolder}`,
    `Account type: ${d.accountType}`,
    `Account number: ${d.accountNumber}`,
    `Branch code: ${d.branchCode} (${d.branchName})`,
    `SWIFT: ${d.swift}`,
  ];
  if (reference) lines.push(`Reference: ${reference}`);
  return lines.join('\n');
}
