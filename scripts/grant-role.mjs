/**
 * Grant or revoke a staff role for an existing account.
 *
 * Mirrors scripts/set-claims.mjs for a single user: writes users/{uid}.role and
 * sets the same value as a custom claim, which is what firestore.rules and the
 * app read (claims are authoritative; the profile doc is display-only).
 *
 * Usage:
 *   ROLE=teacher EMAIL=teacher@example.com node scripts/grant-role.mjs
 *   ROLE=admin EMAIL=admissions@triple4c.com node scripts/grant-role.mjs        # full admin
 *   ROLE=admin-viewer EMAIL=person@example.com node scripts/grant-role.mjs # view-only admin
 *   ROLE=learner EMAIL=someone@example.com node scripts/grant-role.mjs   # revoke staff
 *   DRY_RUN=1 ROLE=admin EMAIL=... node scripts/grant-role.mjs
 *
 * Auth: GOOGLE_APPLICATION_CREDENTIALS (CI service account) or ADC.
 */
import admin from 'firebase-admin';

const svcJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (svcJson) {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(svcJson)) });
} else {
  admin.initializeApp();
}

const auth = admin.auth();
const db = admin.firestore();

const email = (process.env.EMAIL || '').trim();
const role = (process.env.ROLE || '').trim();
const dryRun = process.env.DRY_RUN === '1';

if (!email) throw new Error('Set EMAIL=<address>');
if (!['learner', 'teacher', 'admin', 'admin-viewer'].includes(role)) {
  throw new Error(`ROLE must be learner|teacher|admin|admin-viewer (got "${role}")`);
}

const user = await auth.getUserByEmail(email);
console.log(`${email} → ${user.uid}`);
console.log(`providers: ${JSON.stringify((user.providerData || []).map((p) => p.providerId))}`);
console.log(`before: claims=${JSON.stringify(user.customClaims || {})}`);

// Claim shapes: full admin {role:'admin',admin:true}; view-only admin adds
// viewOnly:true. Other existing claims are preserved; role/admin/viewOnly
// are fully replaced so a demotion/promotion can never leave stale flags.
function claimsForRole(wanted, existing = {}) {
  const next = { ...(existing || {}) };
  delete next.role;
  delete next.admin;
  delete next.viewOnly;
  if (wanted === 'admin') return { ...next, role: 'admin', admin: true };
  if (wanted === 'admin-viewer') return { ...next, role: 'admin', admin: true, viewOnly: true };
  return { ...next, role: wanted };
}
const claims = claimsForRole(role, user.customClaims || {});
const storedRole = role === 'admin-viewer' ? 'admin' : role;
const adminTier = role === 'admin' ? 'full' : role === 'admin-viewer' ? 'view' : null;

if (dryRun) {
  console.log(`[dry] would set claims=${JSON.stringify(claims)}`);
  process.exit(0);
}

await auth.setCustomUserClaims(user.uid, claims);
await db.collection('users').doc(user.uid).set(
  { role: storedRole, adminTier, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
  { merge: true },
);

console.log(`after: claims=${JSON.stringify(claims)} (users/${user.uid} updated)`);
console.log('The user must sign out and back in (or wait for the token refresh) for the claim to apply.');
process.exit(0);
