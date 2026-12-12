/**
 * Read-only diagnostic: list teacher applications with incomplete
 * documents/items. Mirrors the approvals page logic (4 document
 * categories) and also prints the stored missingItems deferred list.
 *
 * Usage: FIREBASE_SERVICE_ACCOUNT_JSON='{...}' node scripts/list-incomplete-teachers.mjs
 * or via Actions: "List incomplete teachers" workflow.
 * Prints names/emails + missing categories only. Never prints ID/tax values.
 */
import admin from 'firebase-admin';

const svcJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (svcJson) {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(svcJson)) });
} else {
  admin.initializeApp();
}

const db = admin.firestore();
const snap = await db.collection('teacher_applications').limit(1000).get();

const DOC_CATEGORIES = [
  { key: 'ID document', get: (d) => d.identity?.idDocuments },
  { key: 'Address proof', get: (d) => d.identity?.addressDocuments },
  { key: 'Qualifications', get: (d) => d.qualifications?.documents },
  { key: 'CV / resume', get: (d) => d.professional?.documents },
];

function iso(ts) {
  const d = ts?.toDate?.();
  return d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : 'unknown-date';
}

const incomplete = [];
const complete = [];
const byStatus = {};

for (const doc of snap.docs) {
  const d = doc.data();
  const status = String(d.status || 'pending');
  byStatus[status] = (byStatus[status] || 0) + 1;

  const missingDocs = DOC_CATEGORIES
    .filter((c) => !Array.isArray(c.get(d)) || c.get(d).length === 0)
    .map((c) => c.key);
  const storedMissing = Array.isArray(d.missingItems)
    ? d.missingItems.filter((x) => typeof x === 'string')
    : [];

  const entry = {
    name: String(d.name || '(no name)'),
    email: String(d.email || ''),
    status,
    submitted: iso(d.submittedAt || d.createdAt),
    missingDocs,
    storedMissing,
  };
  if (missingDocs.length > 0 || storedMissing.length > 0) incomplete.push(entry);
  else complete.push(entry);
}

console.log(`Teacher applications total: ${snap.size}`);
console.log(`By status: ${JSON.stringify(byStatus)}`);
console.log(`Incomplete: ${incomplete.length} | Complete: ${complete.length}`);
console.log('');
for (const t of incomplete) {
  const parts = [];
  if (t.missingDocs.length) parts.push(`missing documents: ${t.missingDocs.join(', ')}`);
  if (t.storedMissing.length) parts.push(`stored missingItems: ${t.storedMissing.join(', ')}`);
  console.log(`INCOMPLETE | ${t.name} <${t.email}> | status=${t.status} | submitted=${t.submitted} | ${parts.join(' | ')}`);
}
for (const t of complete) {
  console.log(`COMPLETE   | ${t.name} <${t.email}> | status=${t.status} | submitted=${t.submitted}`);
}
process.exit(0);
