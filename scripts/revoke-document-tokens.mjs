/**
 * Revoke permanent Firebase download tokens on uploaded registration
 * documents. Firebase mints a bearer token on every upload; while it exists,
 * anyone holding the URL can read the file regardless of Storage rules.
 *
 * The website now stores only storage paths for new documents, and viewers
 * resolve them through rules-checked SDK access or 10-minute signed links.
 * This script clears the tokens left on existing objects.
 *
 * Usage:
 *   FIREBASE_SERVICE_ACCOUNT_JSON='{...}' node scripts/revoke-document-tokens.mjs
 *   DRY_RUN=1 ... (preview only - default in the Actions workflow)
 *
 * Notes:
 *   - Runs as Admin SDK (GitHub Actions), so it works while Cloud Functions
 *     are down. It still needs the GCP billing account settled for object
 *     metadata writes.
 *   - After the tokens are cleared, stored downloadURL values in old
 *     Firestore records stop working by design; the viewer falls back to
 *     rules-checked access.
 */
import admin from 'firebase-admin';

const svcJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (svcJson) {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(svcJson)) });
} else {
  admin.initializeApp();
}

const db = admin.firestore();
const bucketName = process.env.STORAGE_BUCKET;
const bucket = bucketName ? admin.storage().bucket(bucketName) : admin.storage().bucket();
const dryRun = process.env.DRY_RUN === '1';
const PREFIXES = ['registrations/'];

let scanned = 0;
let withToken = 0;
let revoked = 0;
let failed = 0;
const samples = [];

for (const prefix of PREFIXES) {
  const [files] = await bucket.getFiles({ prefix });
  for (const file of files) {
    scanned += 1;
    const [meta] = await file.getMetadata();
    const custom = meta.metadata || {};
    if (!('firebaseStorageDownloadTokens' in custom)) continue;
    withToken += 1;
    if (samples.length < 5) samples.push(file.name);
    if (dryRun) continue;
    try {
      const next = { ...custom };
      delete next.firebaseStorageDownloadTokens;
      await file.setMetadata({ metadata: next });
      revoked += 1;
    } catch (e) {
      failed += 1;
      console.warn(`failed: ${file.name}: ${e?.message || e}`);
    }
  }
}

console.log(`Scanned ${scanned} object(s) under ${PREFIXES.join(', ')}.`);
console.log(`Objects with a permanent download token: ${withToken}.`);
if (samples.length) console.log(`Examples: ${samples.join(' | ')}`);
if (dryRun) {
  console.log('[dry] No tokens changed. Run with DRY_RUN unset to revoke.');
} else {
  console.log(`Revoked ${revoked} token(s). Failed: ${failed}.`);
}

if (!dryRun) {
  await db.collection('audit_logs').add({
    userId: `gh-action:${process.env.GITHUB_ACTOR || 'admin-script'}`,
    userName: `GitHub Actions (${process.env.GITHUB_ACTOR || 'admin-script'})`,
    userRole: 'admin',
    action: 'DOCUMENT_TOKENS_REVOKED',
    resource: PREFIXES.join(','),
    details: `Scanned ${scanned}, revoked ${revoked}, failed ${failed}. Permanent download tokens removed from registration documents.`,
    ipAddress: 'not-collected (github actions)',
    status: failed > 0 ? 'WARNING' : 'SUCCESS',
    timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}
process.exit(failed > 0 ? 1 : 0);
