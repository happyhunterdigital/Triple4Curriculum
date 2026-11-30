import { describe, expect, it } from 'vitest';

// Emulator-style unit tests for claims/rules-adjacent pure logic.
// These mirror the Firestore rules helpers (isAdmin/isStaff, actionUrl and
// file validation) without needing a live emulator.

// ── Pure helpers (duplicated from rules intent for client/test parity) ──
type Role = 'student' | 'lecturer' | 'admin';

function isAdmin(role: unknown): boolean {
  return role === 'admin';
}

function isStaff(role: unknown): boolean {
  return role === 'lecturer' || role === 'admin';
}

function isValidActionUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  // Rules allow only app-relative action URLs (no open redirects).
  return /^\/[a-z0-9\-/_?=&]*$/i.test(url);
}

const ALLOWED_EXT = ['pdf', 'doc', 'docx', 'png', 'jpg', 'jpeg'];
const MAX_KB = 10 * 1024;

function isValidFile(name: unknown, sizeKb: unknown): boolean {
  if (typeof name !== 'string' || typeof sizeKb !== 'number') return false;
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (!ALLOWED_EXT.includes(ext)) return false;
  if (sizeKb <= 0 || sizeKb > MAX_KB) return false;
  return true;
}

describe('claims logic', () => {
  it('isAdmin only true for admin', () => {
    expect(isAdmin('admin')).toBe(true);
    expect(isAdmin('lecturer')).toBe(false);
    expect(isAdmin('student')).toBe(false);
    expect(isAdmin(undefined)).toBe(false);
  });

  it('isStaff true for lecturer + admin', () => {
    expect(isStaff('lecturer')).toBe(true);
    expect(isStaff('admin')).toBe(true);
    expect(isStaff('student')).toBe(false);
  });

  it('students cannot grade (role gate)', () => {
    const canGrade = (r: Role) => isStaff(r);
    expect(canGrade('student')).toBe(false);
    expect(canGrade('lecturer')).toBe(true);
    expect(canGrade('admin')).toBe(true);
  });
});

describe('actionUrl validation', () => {
  it('accepts app-relative urls', () => {
    expect(isValidActionUrl('/assignments')).toBe(true);
    expect(isValidActionUrl('/lectures')).toBe(true);
  });

  it('rejects absolute/external urls (open-redirect guard)', () => {
    expect(isValidActionUrl('https://evil.com')).toBe(false);
    expect(isValidActionUrl('javascript:alert(1)')).toBe(false);
    expect(isValidActionUrl('//evil.com')).toBe(false);
    expect(isValidActionUrl('')).toBe(false);
  });
});

describe('submission file validation', () => {
  it('accepts allowed types within size', () => {
    expect(isValidFile('essay.pdf', 1500)).toBe(true);
    expect(isValidFile('photo.JPG', 500)).toBe(true);
  });

  it('rejects executables / oversize / bad input', () => {
    expect(isValidFile('run.exe', 100)).toBe(false);
    expect(isValidFile('big.pdf', MAX_KB + 1)).toBe(false);
    expect(isValidFile('', 100)).toBe(false);
    expect(isValidFile('a.pdf', -1)).toBe(false);
  });
});

// ── users/{uid} update rule: role and the removal stamp are immutable ──
// Mirrors the `allow update` clause for /users/{userId}: a member may edit
// display fields, but cannot promote themselves or undo a teacher removal.
const ARCHIVAL_FIELDS = ['status', 'removedAt', 'removedBy', 'removalCategory'] as const;

function canUpdateUser(input: {
  actorUid: string;
  targetUid: string;
  isAdmin: boolean;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}): boolean {
  if (input.actorUid !== input.targetUid && !input.isAdmin) return false;
  if (input.after.role !== input.before.role) return false;
  // request.resource.data is the post-merge document, so unchanged fields keep
  // their stored value and compare equal.
  return ARCHIVAL_FIELDS.every((f) => !(f in input.after) || input.after[f] === input.before[f]);
}

describe('users update rule (role + removal stamp immutable)', () => {
  const before = { role: 'learner', name: 'A Learner', status: 'removed', removedAt: 'TS', removalCategory: 'resigned' };

  it('allows a member to edit display fields', () => {
    expect(canUpdateUser({
      actorUid: 'u1', targetUid: 'u1', isAdmin: false,
      before, after: { ...before, name: 'A New Name' },
    })).toBe(true);
  });

  it('blocks self-promotion to teacher/admin', () => {
    expect(canUpdateUser({
      actorUid: 'u1', targetUid: 'u1', isAdmin: false,
      before, after: { ...before, role: 'admin' },
    })).toBe(false);
  });

  it('blocks a removed member from clearing their archival stamp', () => {
    expect(canUpdateUser({
      actorUid: 'u1', targetUid: 'u1', isAdmin: false,
      before, after: { ...before, status: 'active' },
    })).toBe(false);
    expect(canUpdateUser({
      actorUid: 'u1', targetUid: 'u1', isAdmin: false,
      before, after: { ...before, removalCategory: 'other' },
    })).toBe(false);
  });

  it('blocks writing to another member profile without admin', () => {
    expect(canUpdateUser({
      actorUid: 'u1', targetUid: 'u2', isAdmin: false,
      before, after: before,
    })).toBe(false);
  });
});

// Mirrors the students/{uid}.payment.status guard in firestore.rules.
// Server-side writers (PayFast webhook, verifyEftPayment) use the Admin SDK
// and bypass rules, so 'paid' can only arrive from a Cloud Function.
function canClientSetPaymentStatus(beforeStatus: string, afterStatus: string): boolean {
  if (afterStatus !== 'paid') return true;
  return beforeStatus === 'paid';
}

describe('student payment status immutability', () => {
  it('lets a learner keep an invoice-pending or scholarship status', () => {
    expect(canClientSetPaymentStatus('invoice_pending', 'invoice_pending')).toBe(true);
    expect(canClientSetPaymentStatus('scholarship_pending_verification', 'invoice_pending')).toBe(true);
  });

  it('stops a learner marking their own EFT payment as paid', () => {
    expect(canClientSetPaymentStatus('invoice_pending', 'paid')).toBe(false);
  });

  it('is idempotent once a server-side writer has marked it paid', () => {
    expect(canClientSetPaymentStatus('paid', 'paid')).toBe(true);
  });
});
