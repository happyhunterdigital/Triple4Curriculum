import { describe, expect, it } from 'vitest';
import {
  completenessPercent,
  learnerPaymentPending,
  learnerPendingItems,
  missingItemLabel,
  teacherPendingItems,
} from '../src/lib/registrationStatus';

describe('missing item labels', () => {
  it('translates machine keys into friendly labels', () => {
    expect(missingItemLabel('learner', 'date-of-birth')).toBe('Date of birth');
    expect(missingItemLabel('teacher', 'banking-details')).toBe('Banking details for payroll');
  });
  it('humanises unknown keys instead of leaking them raw', () => {
    expect(missingItemLabel('learner', 'some-new-thing')).toBe('Some new thing');
  });
});

describe('learnerPendingItems', () => {
  it('lists everything deferred on a mostly-skipped registration', () => {
    expect(learnerPendingItems({ paymentMethod: 'tuition', uploadCounts: {} })).toEqual([
      'Date of birth',
      'Home address',
      'Previous school',
      'Report cards / transcripts',
    ]);
  });
  it('is empty for a complete record', () => {
    expect(learnerPendingItems({
      dob: '2015-01-01',
      homeAddress: '12 Main Road',
      previousSchool: 'Western Cape High',
      paymentMethod: 'tuition',
      uploadCounts: { learnerTranscripts: 1 },
    })).toEqual([]);
  });
});

describe('teacherPendingItems', () => {
  it('flags payroll and verification items for just-in-time collection', () => {
    const pending = teacherPendingItems({ uploadCounts: {} });
    expect(pending).toContain('Tax identification number');
    expect(pending).toContain('Banking details for payroll');
    expect(pending).toContain('Background check consent');
  });
  it('is empty when the application is complete', () => {
    expect(teacherPendingItems({
      idNumber: '8801235111088',
      addressVerified: true,
      teachingCertificate: 'SACE 1',
      backgroundCheckConsent: true,
      taxId: '1234',
      bankDetails: 'Bank 123',
      uploadCounts: { teacherIdDoc: 1, addressDoc: 1, teacherDegreeDocs: 1, teacherResume: 1 },
    })).toEqual([]);
  });
});

describe('learnerPaymentPending / completenessPercent', () => {
  it('only invoice_pending counts as unpaid', () => {
    expect(learnerPaymentPending('invoice_pending')).toBe(true);
    expect(learnerPaymentPending('paid')).toBe(false);
    expect(learnerPaymentPending(undefined)).toBe(false);
  });
  it('computes a bounded percentage', () => {
    expect(completenessPercent(4, 0)).toBe(100);
    expect(completenessPercent(4, 4)).toBe(0);
    expect(completenessPercent(4, 1)).toBe(75);
    expect(completenessPercent(0, 3)).toBe(100);
  });
});
