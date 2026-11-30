import { describe, expect, it } from 'vitest';
import {
  buildRegistrationRows,
  filterRegistrationRows,
  isAccountOnly,
  registrationCounts,
  registrationKinds,
} from '../src/lib/registrations';
import type { LearnerRegistration, TeacherApplication, User } from '../src/types';

function user(over: Partial<User>): User {
  return {
    id: 'uid-1',
    name: '',
    email: '',
    role: 'student',
    registeredDate: '',
    ...over,
  };
}

function learner(over: Partial<LearnerRegistration>): LearnerRegistration {
  return {
    id: 'uid-1',
    name: '',
    email: '',
    department: '',
    level: '',
    enrollmentStatus: 'active',
    dob: '',
    isMinor: false,
    guardianName: '',
    guardianContact: '',
    homeAddress: '',
    previousSchool: '',
    lastGrade: '',
    transcriptsProvided: false,
    paymentStatus: 'invoice_pending',
    paymentMethod: 'tuition',
    paymentPlan: 'monthly',
    payerName: '',
    eftReference: '',
    provider: 'email',
    documentsCount: 0,
    academicDocuments: [],
    paymentDocuments: [],
    eftProofDocuments: [],
    createdAt: '2026-11-01T09:00:00.000Z',
    ...over,
  };
}

function teacher(over: Partial<TeacherApplication>): TeacherApplication {
  return {
    id: 'uid-2',
    name: '',
    email: '',
    submittedAt: '2026-11-02T09:00:00.000Z',
    status: 'pending',
    highestDegree: '',
    degreeField: '',
    teachingCertificate: '',
    teachingPhase: '',
    yearsExperience: '',
    referenceContact: '',
    backgroundCheckStatus: 'clearance_pending',
    addressProofVerified: false,
    idDocuments: [],
    addressDocuments: [],
    degreeDocuments: [],
    resumeDocuments: [],
    documentsReceived: 0,
    documentsRequired: 4,
    provider: 'google',
    ...over,
  };
}

describe('website registration ledger (join on email)', () => {
  it('folds account + learner registration into one row, case-insensitively', () => {
    const rows = buildRegistrationRows({
      users: [user({ id: 'uid-1', name: 'Thandi Mokoena', email: 'Thandi@Example.org', registeredAt: '2026-10-30T08:00:00.000Z', provider: 'email' })],
      learners: [learner({ id: 'uid-1', name: 'Thandi Mokoena', email: 'thandi@example.org', department: 'Computer Science', level: 'NQF-8' })],
      teachers: [],
    });

    expect(rows).toHaveLength(1);
    const row = rows[0];
    // The key is normalised for the join; the display email keeps the spelling
    // the person actually typed.
    expect(row.key).toBe('thandi@example.org');
    expect(row.email).toBe('Thandi@Example.org');
    // Earliest sign-up wins: the account was created before/with the form.
    expect(row.registeredAt).toBe('2026-10-30T08:00:00.000Z');
    expect(row.account).toBe(true);
    expect(row.provider).toBe('email');
    expect(row.learner?.status).toBe('invoice_pending');
    expect(row.learner?.detail).toBe('Computer Science · NQF-8');
    expect(registrationKinds(row)).toEqual(['learner']);
  });

  it('shows a learner who later applies to teach as a single person with both kinds', () => {
    const rows = buildRegistrationRows({
      users: [user({ id: 'uid-1', email: 'both@example.org', name: 'Both Roles' })],
      learners: [learner({ id: 'uid-1', email: 'both@example.org' })],
      teachers: [teacher({ id: 'uid-1', email: 'both@example.org', highestDegree: 'MEd' })],
    });

    expect(rows).toHaveLength(1);
    expect(registrationKinds(rows[0])).toEqual(['learner', 'teacher']);
    expect(rows[0].teacher?.detail).toBe('MEd');
  });

  it('excludes admin accounts and admin-provisioned directory stubs', () => {
    const rows = buildRegistrationRows({
      users: [
        user({ id: 'admin-1', email: 'admin@triple4c.ac.za', role: 'admin' }),
        user({ id: 'stub-1', email: 'provisioned@triple4c.ac.za', role: 'lecturer', status: 'provisioned' }),
        user({ id: 'real-1', email: 'real@triple4c.ac.za', name: 'Real Signup' }),
      ],
      learners: [],
      teachers: [],
    });

    expect(rows.map((r) => r.email)).toEqual(['real@triple4c.ac.za']);
    expect(rows[0].account).toBe(true);
  });

  it('keeps a real registration even when a provisioned stub shares the email', () => {
    const rows = buildRegistrationRows({
      users: [
        user({ id: 'stub-9', email: 'hire@triple4c.ac.za', role: 'lecturer', status: 'provisioned' }),
        user({ id: 'uid-7', email: 'hire@triple4c.ac.za', name: 'Hire Me', provider: 'google' }),
      ],
      learners: [],
      teachers: [teacher({ id: 'uid-7', email: 'hire@triple4c.ac.za' })],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].account).toBe(true);
    expect(rows[0].provider).toBe('google');
    expect(rows[0].teacher?.status).toBe('pending');
  });

  it('merges an account with no email into its own registration (same uid)', () => {
    const rows = buildRegistrationRows({
      users: [user({ id: 'uid-x', email: '', name: 'Google User', provider: 'google' })],
      learners: [learner({ id: 'uid-x', email: 'google@example.org', name: 'Google User' })],
      teachers: [],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe('google@example.org');
    expect(rows[0].account).toBe(true);
    expect(rows[0].provider).toBe('google');
  });

  it('merges two sign-ups that share an email into one person', () => {
    const rows = buildRegistrationRows({
      users: [
        user({ id: 'uid-a', email: 'dup@example.org', name: 'First Account' }),
        user({ id: 'uid-b', email: 'DUP@example.org', name: 'Second Account' }),
      ],
      learners: [learner({ id: 'uid-b', email: 'dup@example.org', name: 'Second Account' })],
      teachers: [],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].account).toBe(true);
    expect(rows[0].learner?.id).toBe('uid-b');
  });

  it('flags a removed staff account without dropping its registration history', () => {
    const rows = buildRegistrationRows({
      users: [user({ id: 'uid-r', email: 'gone@example.org', status: 'removed' })],
      learners: [],
      teachers: [teacher({ id: 'uid-r', email: 'gone@example.org', status: 'approved' })],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].accountStatus).toBe('removed');
    expect(rows[0].teacher?.status).toBe('approved');
  });

  it('marks a sign-up with no registration form as account only', () => {
    const rows = buildRegistrationRows({
      users: [user({ id: 'uid-3', email: 'half@example.org', name: 'Half Done' })],
      learners: [],
      teachers: [],
    });

    expect(isAccountOnly(rows[0])).toBe(true);
    expect(registrationKinds(rows[0])).toEqual([]);
  });

  it('falls back to the uid as the join key when a form has no email', () => {
    const rows = buildRegistrationRows({
      users: [],
      learners: [learner({ id: 'uid-no-email', name: 'No Email', email: '' })],
      teachers: [],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe('uid:uid-no-email');
    expect(rows[0].email).toBe('');
    expect(rows[0].account).toBe(false);
  });

  it('sorts newest first and puts undated rows last', () => {
    const rows = buildRegistrationRows({
      users: [
        user({ id: 'a', email: 'old@example.org', registeredAt: '2026-09-01T00:00:00.000Z' }),
        user({ id: 'b', email: 'new@example.org', registeredAt: '2026-11-20T00:00:00.000Z' }),
        user({ id: 'c', email: 'none@example.org' }),
      ],
      learners: [],
      teachers: [],
    });

    expect(rows.map((r) => r.email)).toEqual([
      'new@example.org',
      'old@example.org',
      'none@example.org',
    ]);
  });

  it('filters by kind and by free-text email search', () => {
    const rows = buildRegistrationRows({
      users: [],
      learners: [learner({ id: 'l1', email: 'learner@example.org', name: 'Lerato' })],
      teachers: [teacher({ id: 't1', email: 'teacher@example.org', name: 'Thabo', highestDegree: 'PhD' })],
    });

    expect(filterRegistrationRows(rows, { kind: 'learner' })).toHaveLength(1);
    expect(filterRegistrationRows(rows, { kind: 'teacher' })[0].email).toBe('teacher@example.org');
    expect(filterRegistrationRows(rows, { kind: 'account-only' })).toHaveLength(0);
    expect(filterRegistrationRows(rows, { query: '  TEACHER@EXAMPLE.ORG ' })).toHaveLength(1);
    expect(filterRegistrationRows(rows, { query: 'phd' })).toHaveLength(1);
    expect(filterRegistrationRows(rows, { query: 'nobody' })).toHaveLength(0);
  });

  it('counts each category for the header chips', () => {
    const rows = buildRegistrationRows({
      users: [user({ id: 'only', email: 'only@example.org' })],
      learners: [learner({ id: 'l1', email: 'learner@example.org' })],
      teachers: [teacher({ id: 't1', email: 'teacher@example.org' })],
    });

    expect(registrationCounts(rows)).toEqual({
      total: 3,
      learners: 1,
      teachers: 1,
      accountOnly: 1,
    });
  });
});
