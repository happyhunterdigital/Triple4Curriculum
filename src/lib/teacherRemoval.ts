/**
 * Removal of a teacher is a destructive, POPIA-relevant action: the person
 * loses faculty access and the staff record is deleted. The organisation must
 * be able to justify it later, so a recorded reason is mandatory before the
 * callable is allowed to run.
 *
 * These rules are mirrored by the `removeTeacher` Cloud Function
 * (functions/src/index.ts). Keep the two in step; the client copy exists so the
 * admin gets immediate feedback instead of a round trip.
 */

export const TEACHER_REMOVAL_CATEGORIES = [
  { value: 'resigned', label: 'Resigned or contract ended' },
  { value: 'misconduct', label: 'Misconduct or policy violation' },
  { value: 'safeguarding', label: 'Safeguarding or learner-safety concern' },
  { value: 'nonperformance', label: 'Non-performance or abandonment of duties' },
  { value: 'duplicate', label: 'Duplicate or erroneous account' },
  { value: 'other', label: 'Other (explain below)' },
] as const;

export type TeacherRemovalCategory = (typeof TEACHER_REMOVAL_CATEGORIES)[number]['value'];

/** The admin must type this exactly, so removal is never a stray click. */
export const REMOVAL_CONFIRMATION_PHRASE = 'REMOVE';

export const MIN_REMOVAL_DETAIL = 20;
export const MAX_REMOVAL_DETAIL = 1000;

export interface TeacherRemovalDraft {
  category: string;
  detail: string;
  confirmation: string;
}

export type TeacherRemovalValidation =
  | { ok: true; category: TeacherRemovalCategory; detail: string }
  | { ok: false; error: string };

export function isTeacherRemovalCategory(value: unknown): value is TeacherRemovalCategory {
  return TEACHER_REMOVAL_CATEGORIES.some((c) => c.value === value);
}

export function removalCategoryLabel(value: string): string {
  return TEACHER_REMOVAL_CATEGORIES.find((c) => c.value === value)?.label ?? 'Unspecified reason';
}

/** Collapse runs of whitespace so the stored reason is one clean line. */
export function normaliseRemovalDetail(raw: string): string {
  return String(raw ?? '').replace(/\s+/g, ' ').trim();
}

export function validateTeacherRemoval(draft: TeacherRemovalDraft): TeacherRemovalValidation {
  const category = draft.category;
  if (!isTeacherRemovalCategory(category)) {
    return { ok: false, error: 'Select a reason category before removing a teacher.' };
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
export function buildTeacherRemovalAuditDetail(input: {
  targetName: string;
  targetEmail?: string;
  category: string;
  detail: string;
}): string {
  const identity = input.targetEmail
    ? `${input.targetName} (${input.targetEmail})`
    : input.targetName;
  const reason = normaliseRemovalDetail(input.detail);
  return `Removed teacher ${identity}. Category: ${removalCategoryLabel(input.category)}. Reason: ${reason}`;
}
