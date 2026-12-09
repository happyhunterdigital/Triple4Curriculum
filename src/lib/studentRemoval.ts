/**
 * Removal of a learner/student account is destructive and POPIA-relevant:
 * the registration record is deleted and sign-in is disabled. It exists for
 * exactly one purpose — cleaning up test, demo, duplicate or erroneous
 * accounts (and rare withdrawals/safeguarding cases) — so a recorded reason
 * is mandatory before the callable is allowed to run.
 *
 * These rules are mirrored by the `removeStudent` Cloud Function
 * (functions/src/index.ts) and must stay in step with it, exactly like the
 * teacher-removal pair in teacherRemoval.ts.
 */
import {
  MAX_REMOVAL_DETAIL,
  MIN_REMOVAL_DETAIL,
  REMOVAL_CONFIRMATION_PHRASE,
  normaliseRemovalDetail,
} from './teacherRemoval';

export { MAX_REMOVAL_DETAIL, MIN_REMOVAL_DETAIL, REMOVAL_CONFIRMATION_PHRASE, normaliseRemovalDetail };

export const STUDENT_REMOVAL_CATEGORIES = [
  { value: 'test-account', label: 'Test account' },
  { value: 'demo-account', label: 'Demo account' },
  { value: 'duplicate', label: 'Duplicate or erroneous account' },
  { value: 'erroneous-registration', label: 'Registration submitted in error' },
  { value: 'withdrawn', label: 'Withdrawn by learner or guardian' },
  { value: 'safeguarding', label: 'Safeguarding concern' },
  { value: 'other', label: 'Other (explain below)' },
] as const;

export type StudentRemovalCategory = (typeof STUDENT_REMOVAL_CATEGORIES)[number]['value'];

export interface StudentRemovalDraft {
  category: string;
  detail: string;
  confirmation: string;
}

export type StudentRemovalValidation =
  | { ok: true; category: StudentRemovalCategory; detail: string }
  | { ok: false; error: string };

export function isStudentRemovalCategory(value: unknown): value is StudentRemovalCategory {
  return STUDENT_REMOVAL_CATEGORIES.some((c) => c.value === value);
}

export function studentRemovalCategoryLabel(value: string): string {
  return STUDENT_REMOVAL_CATEGORIES.find((c) => c.value === value)?.label ?? 'Unspecified reason';
}

export function validateStudentRemoval(draft: StudentRemovalDraft): StudentRemovalValidation {
  const category = draft.category;
  if (!isStudentRemovalCategory(category)) {
    return { ok: false, error: 'Select a reason category before removing a student.' };
  }

  const detail = normaliseRemovalDetail(draft.detail);
  if (detail.length < MIN_REMOVAL_DETAIL) {
    return {
      ok: false,
      error: `Explain the reason in at least ${MIN_REMOVAL_DETAIL} characters (${detail.length}/${MIN_REMOVAL_DETAIL}). This note is kept in the audit log.`,
    };
  }
  if (detail.length > MAX_REMOVAL_DETAIL) {
    return {
      ok: false,
      error: `Keep the reason under ${MAX_REMOVAL_DETAIL} characters (${detail.length}/${MAX_REMOVAL_DETAIL}).`,
    };
  }

  if (draft.confirmation.trim() !== REMOVAL_CONFIRMATION_PHRASE) {
    return { ok: false, error: `Type ${REMOVAL_CONFIRMATION_PHRASE} to confirm the removal.` };
  }

  return { ok: true, category, detail };
}

/** One immutable audit sentence: who, what, why. */
export function buildStudentRemovalAuditDetail(input: {
  targetName: string;
  targetEmail?: string;
  category: string;
  detail: string;
}): string {
  const identity = input.targetEmail
    ? `${input.targetName} (${input.targetEmail})`
    : input.targetName;
  const reason = normaliseRemovalDetail(input.detail);
  return `Removed student ${identity}. Category: ${studentRemovalCategoryLabel(input.category)}. Reason: ${reason}`;
}
