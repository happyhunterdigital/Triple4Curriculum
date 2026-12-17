/**
 * Bootstrap the real admin tiers and strip demo accounts.
 *
 * Tiers (Firebase custom claims — the only authority firestore.rules,
 * Storage rules and Cloud Functions trust):
 *   FULL admin   { role: 'admin', admin: true }                  circlebackk22@gmail.com,
 *                                                              happyhunterdigital@gmail.com
 *   VIEW admin   { role: 'admin', admin: true, viewOnly: true }  admissions@, info@,
 *                                                              support@triple4c.com,
 *                                                              beauck26@gmail.com,
 *                                                              triple4curriculum@gmail.com
 *
 * Running this also:
 *   - demotes every OTHER account holding an admin claim to view-only, and
 *   - deletes the legacy *@triple4c.demo Auth accounts (the demo seed
 *     script that created them has been removed from the repo).
 *
 * Accounts must already exist in Firebase Auth. If one is missing the
 * script reports it and continues — register that email at
 * https://triple4c.com/onboarding first, then re-run.
 *
 * Usage:
 *   DRY_RUN=1 FIREBASE_SERVICE_ACCOUNT_JSON='{...}' node scripts/bootstrap-admins.mjs
 *   FIREBASE_SERVICE_ACCOUNT_JSON='{...}' node scripts/bootstrap-admins.mjs
 * or via Actions: "Bootstrap admins" workflow (dry-run by default).
 */
import admin from 'firebase-admin';

const ADMIN_TITLES = {
  // Owner: all document tiers (1-7), the only tier that may download originals.
  'happyhunterdigital@gmail.com': 'owner',
  // Principal: tiers 4-7.
  'circlebackk22@gmail.com': 'principal',
  // Head of admin: tiers 3-7.
  'admissions@triple4c.com': 'head',
  // Admin: no document tier; view-only after the owner approves a request.
  'info@triple4c.com': 'admin',
  'support@triple4c.com': 'admin',
  'beauck26@gmail.com': 'admin',
  'triple4curriculum@gmail.com': 'admin',
};
const DEMO_EMAILS = [
  'student@triple4c.demo',
  'lecturer@triple4c.demo',
  'admin@triple4c.demo',
];

const svcJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (svcJson) {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(svcJson)) });
} else {
  admin.initializeApp();
}

const auth = admin.auth();
const db = admin.firestore();
const dryRun = process.env.DRY_RUN === '1';
const ts = admin.firestore.FieldValue.serverTimestamp;

let missing = 0;
let failed = 0;

function claimsForTier(tier, existing = {}) {
  const next = { ...(existing || {}) };
  delete next.role;
  delete next.admin;
  delete next.viewOnly;
  delete next.adminTier;
  return tier === 'admin'
    ? { ...next, role: 'admin', admin: true, adminTier: 'admin', viewOnly: true }
    : { ...next, role: 'admin', admin: true, adminTier: tier };
}

async function grantTier(email, tier) {
  let user;
  try {
    user = await auth.getUserByEmail(email);
  } catch (e) {
    if (e.code === 'auth/user-not-found') {
      console.log(`- ${email}: MISSING in Firebase Auth — register at https://triple4c.com/onboarding first, then re-run.`);
      missing += 1;
      return;
    }
    throw e;
  }
  const claims = claimsForTier(tier, user.customClaims);
  if (dryRun) {
    console.log(`- ${email} (${user.uid}): would set ${JSON.stringify(claims)}`);
    return;
  }
  await auth.setCustomUserClaims(user.uid, claims);
  await db.collection('users').doc(user.uid).set(
    { role: 'admin', adminTier: tier, updatedAt: ts() },
    { merge: true },
  );
  console.log(`- ${email} (${user.uid}): set ${JSON.stringify(claims)}`);
}

async function demoteOtherAdmins() {
  const keep = new Set([...Object.keys(ADMIN_TITLES), ...DEMO_EMAILS]);
  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    pageToken = page.pageToken;
    for (const user of page.users) {
      const claims = user.customClaims || {};
      const isAdmin = claims.role === 'admin' || claims.admin === true;
      if (!isAdmin) continue;
      const email = (user.email || '').toLowerCase();
      if (keep.has(email)) continue;
      if (dryRun) {
        console.log(`- ${email || user.uid}: would demote admin -> request-only`);
        continue;
      }
      await auth.setCustomUserClaims(user.uid, { ...claims, role: 'admin', admin: true, adminTier: 'admin', viewOnly: true });
      await db.collection('users').doc(user.uid).set(
        { role: 'admin', adminTier: 'admin', updatedAt: ts() },
        { merge: true },
      );
      console.log(`- ${email || user.uid}: demoted admin -> request-only`);
    }
  } while (pageToken);
}

async function stripDemoAccounts() {
  for (const email of DEMO_EMAILS) {
    let user;
    try {
      user = await auth.getUserByEmail(email);
    } catch (e) {
      if (e.code === 'auth/user-not-found') continue;
      throw e;
    }
    if (dryRun) {
      console.log(`- ${email} (${user.uid}): would DELETE demo Auth account + users doc`);
      continue;
    }
    await auth.deleteUser(user.uid);
    await db.collection('users').doc(user.uid).delete();
    console.log(`- ${email} (${user.uid}): demo account deleted`);
  }
}

try {
  console.log(`Bootstrap admins (${dryRun ? 'DRY RUN' : 'APPLY'})`);
  for (const [email, tier] of Object.entries(ADMIN_TITLES)) await grantTier(email, tier);
  await demoteOtherAdmins();
  await stripDemoAccounts();
} catch (e) {
  console.error(`FAILED — ${e.message}`);
  failed += 1;
}

console.log(`\nDone. missing=${missing} failed=${failed}${dryRun ? ' (dry run)' : ''}`);
if (missing > 0) {
  console.log('Register the missing account(s) at https://triple4c.com/onboarding, then re-run this bootstrap.');
}
console.log('Admins must sign out/in (or wait for token refresh) to pick up new claims.');
process.exit(failed > 0 || missing > 0 ? 1 : 0);
