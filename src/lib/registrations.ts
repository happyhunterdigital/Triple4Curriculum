/**
 * One ledger of website sign-ups, joined on the email address.
 *
 * Onboarding writes three documents for the same person and the same email:
 *   users/{uid}               - the sign-in account (created at registration)
 *   students/{uid}            - learner registration form
 *   teacher_applications/{uid} - educator application
 *
 * Admins think in people, not collections, so this module folds all three into
 * one row per email. It is also how a double registration (learner first, then
 * teacher applicant) shows up as a single person instead of two strangers.
 *
 * Pure data-in/data-out so the join and filtering can be tested without
 * Firestore.
 */
import type { LearnerRegistration, TeacherApplication, User } from '../types';

export type RegistrationKind = 'learner' | 'teacher';

export type RegistrationFilterKind = 'all' | 'learner' | 'teacher' | 'account-only';

export interface RegistrationEntry {
  /** Source document id (normally the Firebase uid). */
  id: string;
  status: string;
  detail: string;
  at: string;
}

export interface RegistrationRow {
  /** Join key: normalised email, or `uid:<id>` when a record has no email. */
  key: string;
  /** Email exactly as the person entered it (display / mailto). */
  email: string;
  name: string;
  uid?: string;
  /** True when a sign-in account (users/{uid}) exists. */
  account: boolean;
  /** Account status from users/{uid} ('removed' marks a revoked staff account). */
  accountStatus?: string;
  /** 'google' | 'email' | '' as stored on the sign-up documents. */
  provider: string;
  /** ISO timestamp of the earliest known sign-up moment. */
  registeredAt: string;
  learner?: RegistrationEntry;
  teacher?: RegistrationEntry;
}

export function normaliseEmail(value: string | null | undefined): string {
  return String(value ?? '').trim().toLowerCase();
}

function toIso(value: string | undefined | null): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

/** Keep the earlier of two ISO timestamps, tolerating blanks. */
function earliest(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

function detailLine(...parts: Array<string | undefined>): string {
  return parts.map((p) => String(p ?? '').trim()).filter(Boolean).join(' · ');
}

/**
 * Fold users + learner registrations + teacher applications into one row per
 * person. A person is identified by email *or* uid, and the two are unioned:
 * that way an account document with a missing email still merges with the
 * registration form written under the same uid, while two accounts that share
 * an email merge into one row as well.
 *
 * Admin-provisioned accounts and admin accounts are not website registrations,
 * so they are ignored (unless the same email also has a real registration
 * form, which is added below).
 */
export function buildRegistrationRows(input: {
  users: User[];
  learners: LearnerRegistration[];
  teachers: TeacherApplication[];
}): RegistrationRow[] {
  interface Candidate extends Partial<Pick<RegistrationRow, 'learner' | 'teacher' | 'accountStatus'>> {
    id?: string;
    email: string;
    name: string;
    provider: string;
    account: boolean;
    at: string;
  }

  const candidates: Candidate[] = [];

  for (const user of input.users) {
    const role = String(user.role ?? '');
    const status = String(user.status ?? '');
    if (role === 'admin') continue;
    // Accounts an admin typed into the directory never signed up themselves.
    if (status === 'provisioned') continue;
    candidates.push({
      id: user.id,
      email: String(user.email ?? ''),
      name: String(user.name ?? ''),
      provider: String(user.provider ?? ''),
      account: true,
      accountStatus: status || undefined,
      at: toIso(user.registeredAt || user.registeredDate),
    });
  }

  for (const learner of input.learners) {
    candidates.push({
      id: learner.id,
      email: String(learner.email ?? ''),
      name: String(learner.name ?? ''),
      provider: String(learner.provider ?? ''),
      account: false,
      at: toIso(learner.createdAt),
      learner: {
        id: learner.id,
        status: String(learner.paymentStatus || learner.enrollmentStatus || ''),
        detail: detailLine(learner.department, learner.level),
        at: toIso(learner.createdAt),
      },
    });
  }

  for (const teacher of input.teachers) {
    candidates.push({
      id: teacher.id,
      email: String(teacher.email ?? ''),
      name: String(teacher.name ?? ''),
      provider: String(teacher.provider ?? ''),
      account: false,
      at: toIso(teacher.submittedAt),
      teacher: {
        id: teacher.id,
        status: String(teacher.status || 'pending'),
        detail: detailLine(teacher.highestDegree, teacher.teachingPhase),
        at: toIso(teacher.submittedAt),
      },
    });
  }

  // Union email identities with uid identities so either one links the records.
  const parent = new Map<string, string>();
  const find = (node: string): string => {
    const seen = parent.get(node);
    if (seen === undefined) {
      parent.set(node, node);
      return node;
    }
    if (seen === node) return node;
    const root = find(seen);
    parent.set(node, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent.set(rootB, rootA);
  };

  const nodes = candidates.map((candidate) => {
    const email = normaliseEmail(candidate.email);
    if (email && candidate.id) union(`email:${email}`, `uid:${candidate.id}`);
    return email ? `email:${email}` : candidate.id ? `uid:${candidate.id}` : '';
  });

  const grouped = new Map<string, RegistrationRow>();
  candidates.forEach((candidate, index) => {
    const node = nodes[index];
    if (!node) return;
    const root = find(node);
    let row = grouped.get(root);
    if (!row) {
      row = {
        key: '',
        email: '',
        name: '',
        uid: candidate.id,
        account: false,
        provider: '',
        registeredAt: '',
      };
      grouped.set(root, row);
    }
    if (!row.email && candidate.email.trim()) row.email = candidate.email.trim();
    if (!row.name && candidate.name.trim()) row.name = candidate.name.trim();
    if (!row.provider && candidate.provider) row.provider = candidate.provider;
    if (candidate.account) {
      if (!row.account) row.uid = candidate.id ?? row.uid;
      row.account = true;
      if (candidate.accountStatus) row.accountStatus = candidate.accountStatus;
    } else if (!row.uid) {
      row.uid = candidate.id;
    }
    if (candidate.learner) row.learner = candidate.learner;
    if (candidate.teacher) row.teacher = candidate.teacher;
    row.registeredAt = earliest(row.registeredAt, candidate.at);
  });

  const rows = [...grouped.values()];
  for (const row of rows) {
    row.key = normaliseEmail(row.email) || (row.uid ? `uid:${row.uid}` : '');
  }

  return rows.sort((a, b) => {
    // Newest first; rows without a usable date sink to the bottom.
    if (a.registeredAt === b.registeredAt) return a.email.localeCompare(b.email);
    if (!a.registeredAt) return 1;
    if (!b.registeredAt) return -1;
    return b.registeredAt.localeCompare(a.registeredAt);
  });
}

export function registrationKinds(row: RegistrationRow): RegistrationKind[] {
  const kinds: RegistrationKind[] = [];
  if (row.learner) kinds.push('learner');
  if (row.teacher) kinds.push('teacher');
  return kinds;
}

export function isAccountOnly(row: RegistrationRow): boolean {
  return !row.learner && !row.teacher;
}

export function filterRegistrationRows(
  rows: RegistrationRow[],
  filter: { query?: string; kind?: RegistrationFilterKind },
): RegistrationRow[] {
  const kind = filter.kind ?? 'all';
  const q = normaliseEmail(filter.query);
  return rows.filter((row) => {
    if (kind === 'learner' && !row.learner) return false;
    if (kind === 'teacher' && !row.teacher) return false;
    if (kind === 'account-only' && !isAccountOnly(row)) return false;
    if (!q) return true;
    return [
      row.email,
      row.name,
      row.uid,
      row.provider,
      row.learner?.status,
      row.learner?.detail,
      row.teacher?.status,
      row.teacher?.detail,
    ].some((value) => String(value ?? '').toLowerCase().includes(q));
  });
}

/** Summary counts for the ledger header chips. */
export function registrationCounts(rows: RegistrationRow[]) {
  return {
    total: rows.length,
    learners: rows.filter((r) => Boolean(r.learner)).length,
    teachers: rows.filter((r) => Boolean(r.teacher)).length,
    accountOnly: rows.filter(isAccountOnly).length,
  };
}
