/**
 * Human-readable pending-item labels for a submitted registration.
 * The stored/computed `missingItems` keys (see onboardingProgress) are
 * machine keys; dashboards show people sentences. Pure + tested.
 */
import {
  learnerMissingItems,
  teacherMissingItems,
  type LearnerMissingInput,
  type TeacherMissingInput,
} from './onboardingProgress';

export const LEARNER_MISSING_LABELS: Record<string, string> = {
  'date-of-birth': 'Date of birth',
  'home-address': 'Home address',
  'previous-school': 'Previous school',
  transcripts: 'Report cards / transcripts',
  'eft-proof': 'Proof of payment (EFT)',
  'scholarship-documents': 'Scholarship documents',
};

export const TEACHER_MISSING_LABELS: Record<string, string> = {
  'id-number': 'Government ID number',
  'photo-id-document': 'Photo ID document',
  'proof-of-address': 'Proof of address',
  'degree-documents': 'Degree / certificate scans',
  'teaching-certificate': 'Teaching certificate number',
  'background-check-consent': 'Background check consent',
  resume: 'Resume / CV',
  'tax-id': 'Tax identification number',
  'banking-details': 'Banking details for payroll',
};

export function missingItemLabel(kind: 'learner' | 'teacher', key: string): string {
  const map = kind === 'learner' ? LEARNER_MISSING_LABELS : TEACHER_MISSING_LABELS;
  return map[key] || key.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/** Core profile items still outstanding for a learner record. */
export function learnerPendingItems(input: LearnerMissingInput): string[] {
  return learnerMissingItems(input).map((key) => missingItemLabel('learner', key));
}

/** Core profile items still outstanding for a teacher application. */
export function teacherPendingItems(input: TeacherMissingInput): string[] {
  return teacherMissingItems(input).map((key) => missingItemLabel('teacher', key));
}

/** Tuition is tracked separately from profile completeness. */
export function learnerPaymentPending(paymentStatus: string | undefined): boolean {
  return (paymentStatus || '') === 'invoice_pending';
}

/** Progress 0–100 from how many core items are still missing. */
export function completenessPercent(coreTotal: number, missingCount: number): number {
  if (coreTotal <= 0) return 100;
  const done = Math.max(0, coreTotal - missingCount);
  return Math.round((done / coreTotal) * 100);
}

export const PHASE_LABELS: Record<string, string> = {
  Foundation: 'Foundation · Grade R-3',
  Intermediate: 'Intermediate · Grade 4-6',
  Senior: 'Senior · Grade 7-9',
  FET: 'FET · Grade 10-12',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  tuition: 'Tuition (PayFast / card)',
  eft: 'EFT bank transfer',
  scholarship: 'Scholarship',
};
