import { describe, expect, it } from 'vitest';
import {
  MIN_REMOVAL_DETAIL,
  REMOVAL_CONFIRMATION_PHRASE,
  TEACHER_REMOVAL_CATEGORIES,
  buildTeacherRemovalAuditDetail,
  removalCategoryLabel,
  validateTeacherRemoval,
} from '../src/lib/teacherRemoval';

// The removal gate is the accountability control: no reason, no removal.
const complete = {
  category: 'resigned',
  detail: 'Contract ended on 30 November 2026 after a full handover to the HOD.',
  confirmation: REMOVAL_CONFIRMATION_PHRASE,
};

describe('teacher removal accountability gate', () => {
  it('accepts a complete removal with a substantive reason', () => {
    const result = validateTeacherRemoval(complete);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.category).toBe('resigned');
      expect(result.detail).toBe(complete.detail);
    }
  });

  it('rejects a missing or invented category', () => {
    expect(validateTeacherRemoval({ ...complete, category: '' }).ok).toBe(false);
    expect(validateTeacherRemoval({ ...complete, category: 'because' }).ok).toBe(false);
  });

  it('rejects a reason shorter than the minimum', () => {
    const result = validateTeacherRemoval({ ...complete, detail: 'left' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(String(MIN_REMOVAL_DETAIL));
  });

  it('rejects whitespace-only padding', () => {
    const padded = ' '.repeat(MIN_REMOVAL_DETAIL) + '\n\t';
    expect(validateTeacherRemoval({ ...complete, detail: padded }).ok).toBe(false);
  });

  it('rejects an over-long reason so the audit entry stays bounded', () => {
    expect(validateTeacherRemoval({ ...complete, detail: 'x'.repeat(1001) }).ok).toBe(false);
  });

  it('requires the exact typed confirmation phrase', () => {
    expect(validateTeacherRemoval({ ...complete, confirmation: 'remove' }).ok).toBe(false);
    expect(validateTeacherRemoval({ ...complete, confirmation: '' }).ok).toBe(false);
  });

  it('normalises whitespace in the stored reason', () => {
    const result = validateTeacherRemoval({
      ...complete,
      detail: '   Contract   ended\n\nafter handover.  ',
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.detail).toBe('Contract ended after handover.');
  });

  it('builds one audit sentence containing identity, category and reason', () => {
    const detail = buildTeacherRemovalAuditDetail({
      targetName: 'Dr Thabo Mokoena',
      targetEmail: 't.mokoena@triple4c.ac.za',
      category: 'safeguarding',
      detail: 'Escalated to the safeguarding panel on 20 Nov 2026.',
    });
    expect(detail).toContain('Dr Thabo Mokoena');
    expect(detail).toContain('t.mokoena@triple4c.ac.za');
    expect(detail).toContain('Safeguarding');
    expect(detail).toContain('safeguarding panel');
  });

  it('has a stable, closed set of categories with labels', () => {
    expect(TEACHER_REMOVAL_CATEGORIES.length).toBeGreaterThan(0);
    for (const category of TEACHER_REMOVAL_CATEGORIES) {
      expect(category.value).toBeTruthy();
      expect(category.label).toBeTruthy();
      expect(removalCategoryLabel(category.value)).toBe(category.label);
    }
    expect(removalCategoryLabel('not-a-category')).toBe('Unspecified reason');
  });
});
