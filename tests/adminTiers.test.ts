import { describe, expect, it } from 'vitest';
import {
  adminTierFromClaims, canDownloadDocumentTier, canReadDocumentTier,
  learnerDocumentTier, teacherDocumentTier,
} from '../src/lib/adminTiers';

describe('admin document tiers', () => {
  it('maps claims to titles, backwards compatible', () => {
    expect(adminTierFromClaims({ role: 'admin', admin: true, adminTier: 'principal' })).toBe('principal');
    expect(adminTierFromClaims({ role: 'admin', admin: true })).toBe('owner');
    expect(adminTierFromClaims({ role: 'admin', admin: true, viewOnly: true })).toBe('admin');
    expect(adminTierFromClaims({ role: 'learner' })).toBe('admin');
  });

  it('owner reads every tier', () => {
    for (const t of [1, 2, 3, 4, 5, 6, 7] as const) expect(canReadDocumentTier('owner', t)).toBe(true);
  });

  it('head of admin reads 3-7 only', () => {
    expect(canReadDocumentTier('head', 1)).toBe(false);
    expect(canReadDocumentTier('head', 2)).toBe(false);
    expect(canReadDocumentTier('head', 3)).toBe(true);
    expect(canReadDocumentTier('head', 7)).toBe(true);
  });

  it('principal reads 4-7 only', () => {
    expect(canReadDocumentTier('principal', 3)).toBe(false);
    expect(canReadDocumentTier('principal', 4)).toBe(true);
    expect(canReadDocumentTier('principal', 7)).toBe(true);
  });

  it('plain admin reads nothing without a request', () => {
    for (const t of [1, 3, 5, 7] as const) expect(canReadDocumentTier('admin', t)).toBe(false);
  });

  it('only the owner may download', () => {
    expect(canDownloadDocumentTier('owner')).toBe(true);
    expect(canDownloadDocumentTier('head')).toBe(false);
    expect(canDownloadDocumentTier('principal')).toBe(false);
    expect(canDownloadDocumentTier('admin')).toBe(false);
  });

  it('classifies learner and teacher documents', () => {
    expect(learnerDocumentTier('academic')).toBe(5);
    expect(learnerDocumentTier('eft')).toBe(3);
    expect(teacherDocumentTier('identity')).toBe(1);
    expect(teacherDocumentTier('qualifications')).toBe(2);
  });
});
