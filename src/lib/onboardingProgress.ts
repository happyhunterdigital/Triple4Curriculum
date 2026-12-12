/**
 * Pure helpers for the progressive onboarding flow.
 *
 * Onboarding no longer demands every field up front: non-critical data
 * (home address, previous school, documents, tax/banking, ID) can be
 * deferred and collected just-in-time later. These helpers decide what is
 * still missing so the registration record can carry a `missingItems`
 * flag for admissions/admin, and so the learner dashboard can prompt for
 * exactly those items.
 *
 * Kept free of React/Firebase so they are unit-testable.
 */

/** Fields that must never be written to the on-device draft. */
const SENSITIVE_DRAFT_KEYS = [
  'password',
  'idNumber',
  'taxId',
  'bankDetails',
  'companyWebsite',
] as const;

export function sanitizeDraftValues<T extends Record<string, unknown>>(values: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if ((SENSITIVE_DRAFT_KEYS as readonly string[]).includes(key)) continue;
    out[key] = value;
  }
  return out as Partial<T>;
}

/** Mask a sensitive identifier for storage: everything but the last 3 chars. */
export function maskSensitive(value: string | undefined | null, keep = 3): string {
  const v = String(value ?? '');
  return v.length > keep ? '****' + v.slice(-keep) : v;
}

/**
 * True when the date of birth makes the applicant a minor (<18).
 * Returns null when no/invalid DOB was given — the caller treats that as
 * "unknown, collect later" rather than assuming adulthood.
 */
export function isMinorFromDob(dob: string | undefined | null, today: Date = new Date()): boolean | null {
  const raw = String(dob ?? '').trim();
  if (!raw) return null;
  const born = new Date(`${raw}T00:00:00`);
  if (Number.isNaN(born.getTime())) return null;
  let age = today.getFullYear() - born.getFullYear();
  const monthDiff = today.getMonth() - born.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < born.getDate())) age -= 1;
  return age < 18;
}

export interface LearnerMissingInput {
  dob?: string;
  homeAddress?: string;
  previousSchool?: string;
  paymentMethod?: string;
  uploadCounts: Record<string, number>;
}

/** Deferred-item keys for a learner record (admin/dashboard-facing). */
export function learnerMissingItems(v: LearnerMissingInput): string[] {
  const missing: string[] = [];
  if (!String(v.dob ?? '').trim()) missing.push('date-of-birth');
  if (!String(v.homeAddress ?? '').trim()) missing.push('home-address');
  if (!String(v.previousSchool ?? '').trim()) missing.push('previous-school');
  if (!v.uploadCounts.learnerTranscripts) missing.push('transcripts');
  if (v.paymentMethod === 'eft' && !v.uploadCounts.eftProof) missing.push('eft-proof');
  if (v.paymentMethod === 'scholarship' && !v.uploadCounts.scholarshipDoc) missing.push('scholarship-documents');
  return missing;
}

export interface TeacherMissingInput {
  idNumber?: string;
  addressVerified?: boolean;
  teachingCertificate?: string;
  backgroundCheckConsent?: boolean;
  taxId?: string;
  bankDetails?: string;
  uploadCounts: Record<string, number>;
}

/** Deferred-item keys for a teacher application (admin-facing). */
export function teacherMissingItems(v: TeacherMissingInput): string[] {
  const missing: string[] = [];
  if (!String(v.idNumber ?? '').trim()) missing.push('id-number');
  if (!v.uploadCounts.teacherIdDoc) missing.push('photo-id-document');
  if (!v.addressVerified && !v.uploadCounts.addressDoc) missing.push('proof-of-address');
  if (!v.uploadCounts.teacherDegreeDocs) missing.push('degree-documents');
  if (!String(v.teachingCertificate ?? '').trim()) missing.push('teaching-certificate');
  if (!v.backgroundCheckConsent) missing.push('background-check-consent');
  if (!v.uploadCounts.teacherResume) missing.push('resume');
  if (!String(v.taxId ?? '').trim()) missing.push('tax-id');
  if (!String(v.bankDetails ?? '').trim()) missing.push('banking-details');
  return missing;
}

/** Rough minutes remaining for the progress header (1 min/step, floor). */
export function minutesLeft(step: number, totalSteps: number): number {
  return Math.max(0, totalSteps - step);
}
