import { describe, expect, it } from 'vitest';
import {
  isMinorFromDob,
  learnerMissingItems,
  maskSensitive,
  minutesLeft,
  sanitizeDraftValues,
  teacherMissingItems,
} from '../src/lib/onboardingProgress';

describe('isMinorFromDob', () => {
  const today = new Date('2026-12-07T00:00:00');
  it('flags a 10-year-old as a minor', () => {
    expect(isMinorFromDob('2016-05-01', today)).toBe(true);
  });
  it('flags a 30-year-old as an adult', () => {
    expect(isMinorFromDob('1996-05-01', today)).toBe(false);
  });
  it('handles the 18th birthday boundary', () => {
    expect(isMinorFromDob('2008-12-07', today)).toBe(false);
    expect(isMinorFromDob('2008-12-08', today)).toBe(true);
  });
  it('returns null for missing or invalid dates', () => {
    expect(isMinorFromDob('', today)).toBeNull();
    expect(isMinorFromDob(undefined, today)).toBeNull();
    expect(isMinorFromDob('not-a-date', today)).toBeNull();
  });
});

describe('sanitizeDraftValues', () => {
  it('strips password and sensitive identifiers from the on-device draft', () => {
    const draft = sanitizeDraftValues({
      name: 'Sarah',
      password: 'secret1',
      idNumber: '8801235111088',
      taxId: '1234567890',
      bankDetails: 'Bank 123',
      companyWebsite: '',
    });
    expect(draft).toEqual({ name: 'Sarah' });
  });
});

describe('learnerMissingItems', () => {
  it('lists everything deferred when the form was mostly skipped', () => {
    expect(learnerMissingItems({ paymentMethod: 'tuition', uploadCounts: {} })).toEqual([
      'date-of-birth',
      'home-address',
      'previous-school',
      'transcripts',
    ]);
  });
  it('adds EFT proof only for EFT payers', () => {
    const missing = learnerMissingItems({
      dob: '2015-01-01',
      homeAddress: '12 Main Road',
      previousSchool: 'Western Cape High',
      paymentMethod: 'eft',
      uploadCounts: { learnerTranscripts: 1 },
    });
    expect(missing).toEqual(['eft-proof']);
  });
  it('is empty for a complete tuition application', () => {
    expect(learnerMissingItems({
      dob: '2015-01-01',
      homeAddress: '12 Main Road',
      previousSchool: 'Western Cape High',
      paymentMethod: 'tuition',
      uploadCounts: { learnerTranscripts: 2 },
    })).toEqual([]);
  });
});

describe('teacherMissingItems', () => {
  it('defers ID, tax and banking to just-in-time collection', () => {
    const missing = teacherMissingItems({ uploadCounts: {} });
    expect(missing).toContain('id-number');
    expect(missing).toContain('tax-id');
    expect(missing).toContain('banking-details');
    expect(missing).toContain('background-check-consent');
  });
  it('is empty when identity, qualifications and payroll are all provided', () => {
    expect(teacherMissingItems({
      idNumber: '8801235111088',
      addressVerified: true,
      teachingCertificate: 'SACE 123',
      backgroundCheckConsent: true,
      taxId: '1234567890',
      bankDetails: 'Bank 123',
      uploadCounts: { teacherIdDoc: 1, addressDoc: 1, teacherDegreeDocs: 1, teacherResume: 1 },
    })).toEqual([]);
  });
});

describe('maskSensitive', () => {
  it('keeps only the last three characters', () => {
    expect(maskSensitive('8801235111088')).toBe('****088');
    expect(maskSensitive('1234567890')).toBe('****890');
  });
  it('returns short or empty values unchanged', () => {
    expect(maskSensitive('12')).toBe('12');
    expect(maskSensitive('')).toBe('');
    expect(maskSensitive(undefined)).toBe('');
  });
});

describe('minutesLeft', () => {
  it('counts down to zero at the last step', () => {
    expect(minutesLeft(4, 6)).toBe(2);
    expect(minutesLeft(6, 6)).toBe(0);
  });
});
