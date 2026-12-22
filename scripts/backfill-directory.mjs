/**
 * Backfill the public member directory (`directory/{uid}`) from the profile
 * collections, so every existing member is findable in the chat DM picker.
 *
 * The chat page also self-registers each member the first time they open it;
 * this script fills in everybody who has not visited since the feature shipped.
 * Only safe display fields are written (uid, name, role) - never email or the
 * rest of the profile doc, which stays behind the staff-only rules.
 *
 * Usage:
 *   FIREBASE_SERVICE_ACCOUNT_JSON='{...}' node scripts/backfill-directory.mjs
 *   DRY_RUN=1 FIREBASE_SERVICE_ACCOUNT_JSON='{...}' node scripts/backfill-directory.mjs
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

/** Stored role -> the app-facing UserRole used by the directory. */
function appRole(stored) {
  if (stored === 'teacher' || stored === 'lecturer') return 'lecturer';
  if (stored === 'admin') return 'admin';
  return 'student';
}

/** users > teachers > students: first hit wins, later ones only fill gaps. */
const members = new Map();
for (const collection of ['users', 'teachers', 'students']) {
  const snap = await db.collection(collection).get();
  console.log(`${collection}: ${snap.size} docs`);
  for (const doc of snap.docs) {
    const data = doc.data() || {};
    if (data.status === 'removed') continue;
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    if (!name) continue;
    const existing = members.get(doc.id);
    members.set(doc.id, {
      uid: doc.id,
      name: existing?.name || name,
      role: existing?.role || appRole(data.role),
    });
  }
}

let written = 0;
let failed = 0;
for (const member of members.values()) {
  if (dryRun) {
    console.log(`[dry-run] ${member.uid}: ${member.name} (${member.role})`);
    written++;
    continue;
  }
  try {
    await db
      .collection('directory')
      .doc(member.uid)
      .set({ ...member, updatedAt: new Date().toISOString() }, { merge: true });
    written++;
  } catch (e) {
    failed++;
    console.error(`- ${member.uid}: ${e.message}`);
  }
}

console.log(
  `${dryRun ? 'Would write' : 'Wrote'} ${written} directory entries${failed ? `, ${failed} failed` : ''}.`,
);
