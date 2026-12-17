/**
 * Learner document metadata lives in `students/{uid}/private_documents`,
 * NOT on the learner record itself.
 *
 * Why: Firestore rules cannot hide individual fields. The learner record is
 * readable by every staff member (teachers need it for teaching), so document
 * paths/URLs stored there were reachable by any teacher. The subcollection is
 * readable only by the learner, their guardian and admins.
 *
 * The learner record keeps only `documentCounts` (numbers), which staff may
 * see for review badges but which reveal nothing sensitive.
 */
import {
  addDoc, collection, doc, getDoc, getDocs, serverTimestamp, setDoc, writeBatch,
} from 'firebase/firestore';
import { getDb } from './firebase';
import { learnerDocumentTier } from './adminTiers';

export type StudentDocumentKind = 'academic' | 'scholarship' | 'eft';

export interface StudentDocumentCounts {
  academic: number;
  scholarship: number;
  eft: number;
}

export const EMPTY_DOCUMENT_COUNTS: StudentDocumentCounts = { academic: 0, scholarship: 0, eft: 0 };

export interface StudentDocumentMeta {
  name: string;
  size: number;
  type: string;
  path: string;
  downloadURL?: string;
}

export interface StudentDocument extends StudentDocumentMeta {
  id: string;
  kind: StudentDocumentKind;
  downloadURL: string;
}

export function documentCountsOf(data: Record<string, unknown> | undefined): StudentDocumentCounts {
  const raw = (data?.documentCounts ?? {}) as Record<string, unknown>;
  return {
    academic: Number(raw.academic ?? 0) || 0,
    scholarship: Number(raw.scholarship ?? 0) || 0,
    eft: Number(raw.eft ?? 0) || 0,
  };
}

export function totalDocumentCount(counts: StudentDocumentCounts): number {
  return counts.academic + counts.scholarship + counts.eft;
}

/** All private document metadata for one learner (rules: learner/guardian/admin). */
export async function listStudentDocuments(
  studentUid: string,
): Promise<Record<StudentDocumentKind, StudentDocument[]>> {
  const out: Record<StudentDocumentKind, StudentDocument[]> = { academic: [], scholarship: [], eft: [] };
  const db = await getDb();
  const snap = await getDocs(collection(db, 'students', studentUid, 'private_documents'));
  for (const d of snap.docs) {
    const data = d.data() as Record<string, unknown>;
    const kind = data.kind;
    if (kind !== 'academic' && kind !== 'scholarship' && kind !== 'eft') continue;
    out[kind].push({
      id: d.id,
      kind,
      name: String(data.name ?? 'document'),
      size: Number(data.size ?? 0),
      type: String(data.type ?? ''),
      path: String(data.path ?? ''),
      downloadURL: String(data.downloadURL ?? ''),
    });
  }
  return out;
}

/**
 * Replace every document of one kind for a learner (re-upload / replace),
 * then keep the learner record's counts truthful.
 */
export async function replaceStudentDocuments(
  studentUid: string,
  kind: StudentDocumentKind,
  docs: StudentDocumentMeta[],
  options: { parentUid?: string } = {},
): Promise<void> {
  const db = await getDb();
  const col = collection(db, 'students', studentUid, 'private_documents');

  const snap = await getDocs(col);
  const batch = writeBatch(db);
  for (const d of snap.docs) {
    if (d.data().kind === kind) batch.delete(d.ref);
  }
  await batch.commit();

  for (const m of docs) {
    await addDoc(col, {
      kind,
      tier: learnerDocumentTier(kind),
      name: m.name,
      size: m.size,
      type: m.type,
      path: m.path,
      downloadURL: m.downloadURL || '',
      ...(options.parentUid ? { parentUid: options.parentUid } : {}),
      uploadedAt: serverTimestamp(),
    });
  }

  // Recount all kinds from the learner record (readable by the writer).
  const record = await getDoc(doc(db, 'students', studentUid));
  const counts = documentCountsOf(record.data() as Record<string, unknown> | undefined);
  counts[kind] = docs.length;
  await setDoc(doc(db, 'students', studentUid), { documentCounts: counts }, { merge: true });
}
