import React, { useEffect, useState } from 'react';
import { ClipboardList, Loader2, ShieldCheck } from 'lucide-react';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { clearDownloadToken, documentUploadMetadata } from '../../lib/storage';
import { listStudentDocuments, replaceStudentDocuments, type StudentDocumentKind, type StudentDocumentMeta } from '../../lib/studentDocuments';
import { BentoCard } from '../ui/Bento';
import { Input } from '../ui/input';
import { FileUpload, type UploadedFileMeta } from '../ui/FileUpload';
import { useAuth } from '../../lib/authContext';
import { getDb, getStorageClient } from '../../lib/firebase';

interface StudentRecord {
  personal?: { dob?: string; homeAddress?: string };
  academic?: { previousSchool?: string; documents?: UploadedFileMeta[]; transcriptsProvided?: boolean };
  payment?: {
    method?: string;
    documents?: UploadedFileMeta[];
    eft?: { documents?: UploadedFileMeta[] };
  };
  missingItems?: string[];
}

const label = 'text-xs font-medium';

/**
 * Just-in-time profile completion: onboarding no longer blocks on
 * non-critical data, so anything deferred is collected here, in context,
 * with a prompt that disappears once the record is complete.
 * Renders nothing for complete records (or while loading).
 * Pass `studentId` to complete a linked child's record as their guardian.
 */
export const CompleteProfileCard: React.FC<{ studentId?: string }> = ({ studentId }) => {
  const { currentUser } = useAuth();
  const [record, setRecord] = useState<StudentRecord | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [dob, setDob] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [previousSchool, setPreviousSchool] = useState('');
  const [transcriptFiles, setTranscriptFiles] = useState<UploadedFileMeta[]>([]);
  const [proofFiles, setProofFiles] = useState<UploadedFileMeta[]>([]);
  const [existingDocs, setExistingDocs] = useState<Record<StudentDocumentKind, StudentDocumentMeta[]>>({
    academic: [], scholarship: [], eft: [],
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const uid = currentUser?.id;
  const targetId = studentId || uid;

  useEffect(() => {
    let cancelled = false;
    if (!targetId) return;
    (async () => {
      try {
        const db = await getDb();
        const snap = await getDoc(doc(db, 'students', targetId));
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() as StudentRecord;
          setRecord(data);
          setDob(data.personal?.dob || '');
          setHomeAddress(data.personal?.homeAddress || '');
          setPreviousSchool(data.academic?.previousSchool || '');
        }
        // Document metadata lives in the restricted subcollection.
        const docs = await listStudentDocuments(targetId);
        if (!cancelled) setExistingDocs(docs);
      } catch {
        // A failed read simply hides the prompt — never block the dashboard.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [targetId]);

  const uploadNow = async (file: File): Promise<UploadedFileMeta> => {
    if (!uid) throw new Error('Please sign in again to upload documents.');
    const storage = await getStorageClient();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `registrations/${uid}/${Date.now()}_${safeName}`;
    const storageRef = ref(storage, path);
    await uploadBytes(storageRef, file, documentUploadMetadata(file));
    // Path only: no permanent download URL goes into the ledger.
    await clearDownloadToken(storageRef);
    return { path, name: file.name, size: file.size, type: file.type, downloadURL: '' };
  };

  if (!loaded || !record || dismissed) return null;

  const needsDob = !String(record.personal?.dob || '').trim();
  const needsAddress = !String(record.personal?.homeAddress || '').trim();
  const needsSchool = !String(record.academic?.previousSchool || '').trim();
  const needsTranscripts = existingDocs.academic.length === 0;
  const method = String(record.payment?.method || '').toLowerCase();
  const needsEftProof = method === 'eft' && existingDocs.eft.length === 0;
  const needsScholarshipDocs = method === 'scholarship' && existingDocs.scholarship.length === 0;

  const missingCount = [needsDob, needsAddress, needsSchool, needsTranscripts, needsEftProof, needsScholarshipDocs]
    .filter(Boolean).length;

  if (missingCount === 0) return null;

  const save = async () => {
    if (!targetId) return;
    setError(null);
    setSaving(true);
    try {
      const db = await getDb();
      const updates: Record<string, unknown> = {};
      if (needsDob && dob.trim()) updates['personal.dob'] = dob.trim();
      if (needsAddress && homeAddress.trim()) updates['personal.homeAddress'] = homeAddress.trim();
      if (needsSchool && previousSchool.trim()) updates['academic.previousSchool'] = previousSchool.trim();
      if (transcriptFiles.length > 0) updates['academic.transcriptsProvided'] = true;
      const proofKind: StudentDocumentKind = method === 'eft' ? 'eft' : 'scholarship';
      const hasDocuments = transcriptFiles.length > 0 || proofFiles.length > 0;
      if (Object.keys(updates).length === 0 && !hasDocuments) {
        setError('Add at least one detail or document, then save — or remind yourself later.');
        setSaving(false);
        return;
      }

      // Recompute what remains so the flag on the record stays truthful.
      const stillMissing: string[] = [];
      if (needsDob && !String(updates['personal.dob'] || '').trim()) stillMissing.push('date-of-birth');
      if (needsAddress && !String(updates['personal.homeAddress'] || '').trim()) stillMissing.push('home-address');
      if (needsSchool && !String(updates['academic.previousSchool'] || '').trim()) stillMissing.push('previous-school');
      if (needsTranscripts && transcriptFiles.length === 0) stillMissing.push('transcripts');
      if (needsEftProof && proofFiles.length === 0) stillMissing.push('eft-proof');
      if (needsScholarshipDocs && proofFiles.length === 0) stillMissing.push('scholarship-documents');
      updates.missingItems = stillMissing;
      updates.profileComplete = stillMissing.length === 0;

      if (Object.keys(updates).length > 0) await updateDoc(doc(db, 'students', targetId), updates);

      // Sensitive document metadata goes to the restricted subcollection.
      const academicNext = [...existingDocs.academic, ...transcriptFiles];
      const proofNext = [...existingDocs[proofKind], ...proofFiles];
      if (transcriptFiles.length > 0) await replaceStudentDocuments(targetId, 'academic', academicNext);
      if (proofFiles.length > 0) await replaceStudentDocuments(targetId, proofKind, proofNext);
      setExistingDocs(prev => ({
        ...prev,
        academic: transcriptFiles.length > 0 ? academicNext : prev.academic,
        [proofKind]: proofFiles.length > 0 ? proofNext : prev[proofKind],
      }));

      setDone(true);
      setRecord({
        ...record,
        personal: {
          dob: needsDob ? dob.trim() : record.personal?.dob,
          homeAddress: needsAddress ? homeAddress.trim() : record.personal?.homeAddress,
        },
        academic: {
          ...record.academic,
          previousSchool: needsSchool ? previousSchool.trim() : record.academic?.previousSchool,
        },
      });
    } catch {
      setError('Your details could not be saved. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <BentoCard eyebrow="Profile" title="Complete your profile" icon={<ShieldCheck size={16} className="text-[#15803D]" />} className="lg:col-span-4">
        <p className="flex items-center gap-2 text-sm text-[#166534]">
          <ShieldCheck size={16} className="shrink-0" /> Saved — thank you. Anything still outstanding will keep showing here until it's complete.
        </p>
      </BentoCard>
    );
  }

  return (
    <BentoCard
      accent="yellow"
      eyebrow="Almost there"
      title="Complete your profile"
      icon={<ClipboardList size={16} className="text-[#92400E]" />}
      className="lg:col-span-4"
      action={
        <button type="button" onClick={() => setDismissed(true)} className="text-[11px] font-bold uppercase tracking-widest text-[#92400E] underline underline-offset-2">
          Remind me later
        </button>
      }
    >
      <p className="text-xs leading-relaxed text-[#92400E]">
        Registration didn't need everything up front. Add the {missingCount} remaining item{missingCount === 1 ? '' : 's'} now —
        it unlocks a smoother admissions review{method === 'eft' ? ' and confirms your EFT payment' : ''}.
      </p>

      <div className="mt-3 space-y-3">
        {needsDob && (
          <div className="space-y-1.5">
            <label className={label} htmlFor="cp-dob">Date of birth</label>
            <Input id="cp-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
          </div>
        )}
        {needsAddress && (
          <div className="space-y-1.5">
            <label className={label} htmlFor="cp-address">Home address</label>
            <Input id="cp-address" placeholder="12 Main Road, Cape Town, 8001" value={homeAddress} onChange={(e) => setHomeAddress(e.target.value)} />
          </div>
        )}
        {needsSchool && (
          <div className="space-y-1.5">
            <label className={label} htmlFor="cp-school">Previous school</label>
            <Input id="cp-school" placeholder="Western Cape High" value={previousSchool} onChange={(e) => setPreviousSchool(e.target.value)} />
          </div>
        )}
        {needsTranscripts && (
          <FileUpload
            label="Report cards / transcripts / placement results"
            multiple
            hint="Photos of paper reports are fine - JPG, PNG, WebP or PDF, max 10 MB each."
            uploaded={transcriptFiles}
            uploadFile={uploadNow}
            onUploaded={setTranscriptFiles}
          />
        )}
        {needsEftProof && (
          <FileUpload
            label="Proof of payment (EFT)"
            hint="Bank slip or confirmation screenshot so admissions can verify your deposit."
            uploaded={proofFiles}
            uploadFile={uploadNow}
            onUploaded={setProofFiles}
          />
        )}
        {needsScholarshipDocs && (
          <FileUpload
            label="Scholarship documentation"
            multiple
            hint="Documents needed to assess your scholarship application."
            uploaded={proofFiles}
            uploadFile={uploadNow}
            onUploaded={setProofFiles}
          />
        )}
      </div>

      {error && (
        <p className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#991B1B]">{error}</p>
      )}

      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--color-t4c-black)] px-5 py-2 text-[11px] font-bold uppercase tracking-widest text-white transition-colors hover:brightness-110 disabled:opacity-60"
      >
        {saving ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
        {saving ? 'Saving…' : 'Save details'}
      </button>
    </BentoCard>
  );
};
