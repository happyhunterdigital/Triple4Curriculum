/**
 * Migrate embedded learner document metadata out of the staff-readable
 * learner record into `students/{uid}/private_documents`.
 *
 * Before: academic.documents, payment.documents, payment.eft.documents were
 * readable by every teacher (they can read the learner record).
 * After: the subcollection is readable only by the learner, guardian and
 * admins, and the learner record keeps just `documentCounts`.
 *
 * Usage:
 *   FIREBASE_SERVICE_ACCOUNT_JSON='{...}' node scripts/migrate-student-documents.mjs
 *   DRY_RUN=1 ... (preview - default in the Actions workflow)
 */
import admin from 'firebase-admin';

const svcJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (svcJson) {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(svcJson)) });
} else {
  admin.initializeApp();
}

const db = admin.firestore();
const dryRun = process.env.DRY_RUN === '1';

const KINDS = [
  { kind: 'academic', get: (d) => d.academic?.documents, field: 'academic.documents' },
  { kind: 'scholarship', get: (d) => d.payment?.documents, field: 'payment.documents' },
  { kind: 'eft', get: (d) => d.payment?.eft?.documents, field: 'payment.eft.documents' },
];

let scanned = 0;
let learnersChanged = 0;
let documentsMoved = 0;
let failed = 0;

const snap = await db.collection('students').limit(5000).get();

for (const learner of snap.docs) {
  scanned += 1;
  const data = learner.data();
  const counts = { academic: 0, scholarship: 0, eft: 0 };

  // Count documents already in the subcollection so the record stays truthful.
  const existing = await learner.ref.collection('private_documents').get();
  for (const d of existing.docs) {
    const kind = d.data().kind;
    if (kind in counts) counts[kind] += 1;
  }

  const pending = [];
  for (const { kind, get, field } of KINDS) {
    const docs = Array.isArray(get(data)) ? get(data).filter((x) => x && typeof x === 'object') : [];
    if (docs.length > 0) pending.push({ kind, docs, field });
    counts[kind] += docs.length;
  }
  if (pending.length === 0) continue;
  learnersChanged += 1;
  documentsMoved += pending.reduce((n, p) => n + p.docs.length, 0);

  if (dryRun) {
    console.log(`[dry] ${learner.id} <${data.email || 'no email'}>: ${pending.map((p) => `${p.kind}=${p.docs.length}`).join(', ')}`);
    continue;
  }

  try {
    const batch = db.batch();
    for (const { kind, docs, field } of pending) {
      for (const m of docs) {
        batch.set(learner.ref.collection('private_documents').doc(), {
          kind,
          name: String(m.name || 'document'),
          size: Number(m.size || 0),
          type: String(m.type || ''),
          path: String(m.path || ''),
          downloadURL: String(m.downloadURL || ''),
          ...(typeof data.parentUid === 'string' && data.parentUid ? { parentUid: data.parentUid } : {}),
          migratedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
      batch.update(learner.ref, { [field]: [] });
    }
    batch.set(learner.ref, { documentCounts: counts }, { merge: true });
    await batch.commit();
    console.log(`migrated ${learner.id}: ${pending.map((p) => `${p.kind}=${p.docs.length}`).join(', ')}`);
  } catch (e) {
    failed += 1;
    console.warn(`failed ${learner.id}: ${e?.message || e}`);
  }
}

console.log(`Scanned ${scanned} learner(s). Changed ${learnersChanged}. Documents moved ${documentsMoved}. Failed ${failed}.${dryRun ? ' (dry run)' : ''}`);

if (!dryRun) {
  await db.collection('audit_logs').add({
    userId: `gh-action:${process.env.GITHUB_ACTOR || 'admin-script'}`,
    userName: `GitHub Actions (${process.env.GITHUB_ACTOR || 'admin-script'})`,
    userRole: 'admin',
    action: 'STUDENT_DOCUMENTS_MIGRATED',
    resource: 'students/*/private_documents',
    details: `Moved ${documentsMoved} document metadata record(s) for ${learnersChanged} learner(s) into the restricted subcollection. Failed ${failed}.`,
    ipAddress: 'not-collected (github actions)',
    status: failed > 0 ? 'WARNING' : 'SUCCESS',
    timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}
process.exit(failed > 0 ? 1 : 0);
