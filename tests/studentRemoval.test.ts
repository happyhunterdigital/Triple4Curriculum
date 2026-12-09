import { describe, expect, it } from 'vitest';
import {
  STUDENT_REMOVAL_CATEGORIES,
  isStudentRemovalCategory,
  validateStudentRemoval,
} from '../src/lib/studentRemoval';
import { adminViewOnlyFromClaims, roleFromClaims } from '../src/lib/claims';

const complete = {
  category: 'duplicate',
  detail: 'Duplicate registration: same learner enrolled twice with different emails.',
  confirmation: 'REMOVE',
};

describe('validateStudentRemoval', () => {
  it('accepts a complete draft', () => {
    const result = validateStudentRemoval(complete);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.category).toBe('duplicate');
  });

  it('rejects unknown or missing categories', () => {
    expect(validateStudentRemoval({ ...complete, category: '' }).ok).toBe(false);
    expect(validateStudentRemoval({ ...complete, category: 'because' }).ok).toBe(false);
    expect(validateStudentRemoval({ ...complete, category: 'resigned' }).ok).toBe(false);
  });

  it('requires at least 20 characters of detail', () => {
    const result = validateStudentRemoval({ ...complete, detail: 'test' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('20');
  });

  it('requires the exact REMOVE confirmation', () => {
    expect(validateStudentRemoval({ ...complete, confirmation: 'remove' }).ok).toBe(false);
    expect(validateStudentRemoval({ ...complete, confirmation: '' }).ok).toBe(false);
  });

  it('offers the cleanup categories (test/demo/duplicate)', () => {
    const values = STUDENT_REMOVAL_CATEGORIES.map((c) => c.value);
    expect(values).toContain('test-account');
    expect(values).toContain('demo-account');
    expect(values).toContain('duplicate');
    expect(isStudentRemovalCategory('test-account')).toBe(true);
  });
});

describe('admin tiers from claims', () => {
  it('full admin resolves to admin and is not view-only', () => {
    const claims = { role: 'admin', admin: true };
    expect(roleFromClaims(claims)).toBe('admin');
    expect(adminViewOnlyFromClaims(claims)).toBe(false);
  });

  it('view-only admin still resolves to admin (routes open) but is flagged', () => {
    const claims = { role: 'admin', admin: true, viewOnly: true };
    expect(roleFromClaims(claims)).toBe('admin');
    expect(adminViewOnlyFromClaims(claims)).toBe(true);
  });

  it('viewOnly without an admin claim grants nothing', () => {
    expect(roleFromClaims({ role: 'learner', viewOnly: true })).toBe('student');
    expect(adminViewOnlyFromClaims({ role: 'learner', viewOnly: true })).toBe(false);
    expect(adminViewOnlyFromClaims(undefined)).toBe(false);
  });
});
