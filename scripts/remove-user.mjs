/**
 * Remove a teacher or learner account — Admin SDK equivalent of the
 * removeTeacher / removeStudent Cloud Functions.
 *
 * Exists as an interim path while Cloud Functions are unavailable
 * (billing suspension): runs from GitHub Actions with the service
 * account, so it does not depend on callable functions.
 *
 * Safety mirrors the functions exactly:
 *   - reason category + >= 20 chars of detail + typed REMOVE required
 *   - refuses admin accounts and accounts that are neither teacher nor learner
 *   - teacher: claim -> learner, sign-in disabled, tokens revoked,
 *     teachers/{uid} deleted, users/{uid} archived stub
 *   - learner: sign-in disabled, tokens revoked, students/{uid} deleted,
 *     users/{uid} archived stub
 *   - audit_logs entry written in the same batch (actor = GH actor)
 *
 * Usage:
 *   EMAIL=person@example.com CATEGORY=duplicate DETAIL='...' CONFIRM_REMOVE=REMOVE \
 *     FIREBASE_SERVICE_ACCOUNT_JSON='{...}' node scripts/remove-user.mjs
 *   DRY_RUN=1 ... (preview only)
 */
import admin from 'firebase-admin';

const TEACHER_CATEGORIES = {
  resigned: 'Resigned or contract ended',
  misconduct: 'Misconduct or policy violation',
  safeguarding: 'Safeguarding or learner-safety concern',
  nonperformance: 'Non-performance or abandonment of duties',
  duplicate: 'Duplicate or erroneous account',
  other: 'Other',
};
const STUDENT_CATEGORIES = {
  'test-account': 'Test account',
  'demo-account': 'Demo account',
  duplicate: 'Duplicate or erroneous account',
  'erroneous-registration': 'Registration submitted in error',
  withdrawn: 'Withdrawn by learner or guardian',
  safeguarding: 'Safeguarding concern',
  other: 'Other',
};

const email = (process.env.EMAIL || '').trim();
const category = (process.env.CATEGORY || '').trim();
const detailRaw = String(process.env.DETAIL || '');
const confirmation = (process.env.CONFIRM_REMOVE || '').trim();
const dryRun = process.env.DRY_RUN === '1';
const forceKindRaw = (process.env.KIND_OVERRIDE || 'auto').trim();
if (!['auto', 'teacher', 'learner'].includes(forceKindRaw)) {
  throw new Error(`KIND_OVERRIDE must be auto|teacher|learner (got "${forceKindRaw}")`);
}
const forced = forceKindRaw !== 'auto';
const actor = process.env.GITHUB_ACTOR || 'admin-script';
const actorId = `gh-action:${actor}`;

if (!email) throw new Error('Set EMAIL=<address>');
if (confirmation !== 'REMOVE') throw new Error('Type REMOVE in CONFIRM_REMOVE to proceed.');
const detail = detailRaw.replace(/\s+/g, ' ').trim();
if (detail.length < 20 || detail.length > 1000) {
  throw new Error(`DETAIL must be 20-1000 characters after trimming (got ${detail.length}).`);
}

const svcJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (svcJson) {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(svcJson)) });
} else {
  admin.initializeApp();
}
const auth = admin.auth();
const db = admin.firestore();
const ts = admin.firestore.FieldValue.serverTimestamp;

// The Auth account may not exist (provisioned directory profile that never
// registered). Mirror removeTeacher: fall back to the users/{uid} profile
// doc found by email, and skip Auth operations when there is no login.
let user = null;
let uid = '';
try {
  user = await auth.getUserByEmail(email);
  uid = user.uid;
} catch (err) {
  if (err?.code !== 'auth/user-not-found') throw err;
  // Exact-match misses case/whitespace variants (the admin UI search is a
  // case-insensitive substring match), so scan directory profiles the same way.
  const all = await db.collection('users').limit(5000).get();
  const needle = email.toLowerCase();
  const hits = all.docs.filter(
    (d) => String(d.data()?.email || '').trim().toLowerCase().includes(needle),
  );
  if (hits.length === 0) throw new Error(`No Auth account and no directory profile for ${email}.`);
  if (hits.length > 1) {
    throw new Error(
      `Multiple directory profiles match "${email}": ${hits.map((h) => `${h.id} <${h.data()?.email}>`).join(', ')}. Refine the email.`,
    );
  }
  const hit = hits[0];
  uid = hit.id;
  console.log(`${email} → ${uid}: no Auth login (directory profile only, stored email="${hit.data()?.email}")`);
}
console.log(`${email} → ${uid} (claims=${JSON.stringify(user?.customClaims || {})})`);

const [userSnap, teacherSnap, studentSnap, teacherAppSnap] = await Promise.all([
  db.collection('users').doc(uid).get(),
  db.collection('teachers').doc(uid).get(),
  db.collection('students').doc(uid).get(),
  db.collection('teacher_applications').doc(uid).get(),
]);

const claimRole = typeof user?.customClaims?.role === 'string' ? user.customClaims.role : undefined;
const profileRole = String(userSnap.data()?.role ?? '');
const profileStatus = String(userSnap.data()?.status ?? '');

if (claimRole === 'admin' || profileRole === 'admin') {
  throw new Error('This account is an administrator. Remove the admin role first.');
}
if (profileStatus === 'removed') {
  throw new Error('This account has already been removed.');
}

const isTeacher =
  claimRole === 'teacher' || claimRole === 'lecturer' ||
  profileRole === 'teacher' || profileRole === 'lecturer' ||
  teacherSnap.exists;
const isStudent =
  claimRole === 'learner' || claimRole === 'student' ||
  profileRole === 'learner' || profileRole === 'student' ||
  studentSnap.exists;

let kind;
let labels;
if (forced) {
  // Operator explicitly chose the kind (e.g. a learner record on an account
  // that also holds a test teacher application). All other guards above
  // (admin refusal, already-removed, category/detail validation) still apply.
  kind = forceKindRaw === 'teacher' ? 'teacher' : 'learner';
  labels = kind === 'teacher' ? TEACHER_CATEGORIES : STUDENT_CATEGORIES;
  if (kind === 'teacher' && !isTeacher) {
    throw new Error('Forced kind=teacher but this account shows no teacher role/record.');
  }
  if (kind === 'learner' && !isStudent) {
    throw new Error('Forced kind=learner but this account shows no learner role/record.');
  }
} else if (isTeacher && teacherAppSnap.exists && claimRole !== 'teacher' && claimRole !== 'lecturer' && profileRole !== 'teacher' && profileRole !== 'lecturer' && !teacherSnap.exists) {
  // Pending applicant with no staff grant yet: use Approvals reject instead.
  throw new Error('This is a pending teacher APPLICATION with no staff access yet — reject it in /admin/approvals instead.');
} else if (isTeacher) {
  kind = 'teacher';
  labels = TEACHER_CATEGORIES;
} else if (isStudent && !teacherAppSnap.exists) {
  kind = 'learner';
  labels = STUDENT_CATEGORIES;
} else {
  throw new Error('This account is neither a provisioned teacher nor a learner (or it is staff — use the matching flow).');
}
if (!(category in labels)) {
  throw new Error(`CATEGORY "${category}" is invalid for a ${kind}. Valid: ${Object.keys(labels).join(', ')}`);
}

const targetName = user?.displayName || String(userSnap.data()?.name ?? '') || email;
console.log(`kind=${kind} category=${category} dryRun=${dryRun}`);

if (dryRun) {
  console.log(`[dry] would remove ${kind} ${targetName} <${email}> and write audit entry`);
  process.exit(0);
}

if (user) {
  if (kind === 'teacher') {
    await auth.setCustomUserClaims(uid, { role: 'learner' });
  }
  await auth.updateUser(uid, { disabled: true });
  await auth.revokeRefreshTokens(uid);
}

const now = ts();
const auditRef = db.collection('audit_logs').doc();
const batch = db.batch();
if (kind === 'teacher' && teacherSnap.exists) batch.delete(db.collection('teachers').doc(uid));
if (kind === 'learner' && studentSnap.exists) batch.delete(db.collection('students').doc(uid));

batch.set(
  db.collection('users').doc(uid),
  {
    ...(kind === 'teacher' ? { role: 'learner' } : {}),
    status: 'removed',
    removedAt: now,
    removedBy: actorId,
    removalCategory: category,
    updatedAt: now,
  },
  { merge: true },
);
batch.set(auditRef, {
  userId: actorId,
  userName: `GitHub Actions (${actor})`,
  userRole: 'admin',
  action: kind === 'teacher' ? 'REMOVE_TEACHER' : 'REMOVE_STUDENT',
  resource: kind === 'teacher' ? `/teachers/${uid}` : `/students/${uid}`,
  details: `Removed ${kind} ${targetName} (${email}). Category: ${labels[category]}. Reason: ${detail}${forced ? ' [kind forced by operator]' : ''}`,
  ipAddress: 'not-collected (github actions)',
  status: 'SUCCESS',
  popiaCompliant: true,
  timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
  createdAt: now,
  targetUid: uid,
  targetEmail: email,
  reasonCategory: category,
  reasonDetail: detail,
});
await batch.commit();

console.log(`Removed ${kind} ${targetName} <${email}>. Audit ref ${auditRef.id}. Sign-in disabled.`);
process.exit(0);
