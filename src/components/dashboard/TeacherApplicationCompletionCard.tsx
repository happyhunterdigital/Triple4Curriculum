import React, { useEffect, useState } from 'react';
import { ClipboardList, Loader2, ShieldCheck } from 'lucide-react';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { clearDownloadToken, documentUploadMetadata } from '../../lib/storage';
import { BentoCard } from '../ui/Bento';
import { Input } from '../ui/input';
import { FileUpload, type UploadedFileMeta } from '../ui/FileUpload';
import { useAuth } from '../../lib/authContext';
import { getDb, getStorageClient } from '../../lib/firebase';
import { maskSensitive, teacherMissingItems } from '../../lib/onboardingProgress';
import { missingItemLabel } from '../../lib/registrationStatus';

type DocData = Record<string, any>;

const label = 'text-xs font-medium';

function filesOf(value: unknown): UploadedFileMeta[] {
  return Array.isArray(value) ? (value as UploadedFileMeta[]) : [];
}

function sameFiles(a: UploadedFileMeta[], b: UploadedFileMeta[]): boolean {
  if (a.length !== b.length) return false;
  const sig = (f: UploadedFileMeta) => `${f.path}|${f.name}|${f.size}`;
  const bs = new Set(b.map(sig));
  return a.every((f) => bs.has(sig(f)));
}

function computeMissing(d: DocData): string[] {
  const identity = d.identity || {};
  const qualifications = d.qualifications || {};
  const professional = d.professional || {};
  const background = d.backgroundCheck || {};
  const payroll = d.payroll || {};
  return teacherMissingItems({
    idNumber: String(identity.idNumberMasked || ''),
    addressVerified: !!identity.addressProofVerified,
    teachingCertificate: String(qualifications.teachingCertificate || ''),
    backgroundCheckConsent: !!background.consented,
    taxId: String(payroll.taxIdMasked || ''),
    bankDetails: payroll.bankProvided ? 'provided' : '',
    uploadCounts: {
      teacherIdDoc: filesOf(identity.idDocuments).length,
      addressDoc: filesOf(identity.addressDocuments).length,
      teacherDegreeDocs: filesOf(qualifications.documents).length,
      teacherResume: filesOf(professional.documents).length,
    },
  });
}

/**
 * Self-serve completion AND document re-submission for a PENDING teacher
 * application: the applicant adds anything deferred at sign-up and can
 * replace any previously uploaded document (wrong scan, clearer copy)
 * before approval. Existing files are pre-loaded and removable; saving
 * writes the current sets back. Guarded by firestore.rules — owners may
 * update their own pending application but can never touch status,
 * verification, role or background-check status. Removed files are
 * unlinked from the application; their Storage objects are orphaned
 * (same behaviour as learner completion) and cleaned up by retention.
 */
export const TeacherApplicationCompletionCard: React.FC = () => {
  const { currentUser } = useAuth();
  const [data, setData] = useState<DocData | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [idNumber, setIdNumber] = useState('');
  const [teachingCertificate, setTeachingCertificate] = useState('');
  const [taxId, setTaxId] = useState('');
  const [bankDetails, setBankDetails] = useState('');
  const [backgroundConsent, setBackgroundConsent] = useState(false);
  const [addressVerified, setAddressVerified] = useState(false);
  const [idFiles, setIdFiles] = useState<UploadedFileMeta[]>([]);
  const [addressFiles, setAddressFiles] = useState<UploadedFileMeta[]>([]);
  const [degreeFiles, setDegreeFiles] = useState<UploadedFileMeta[]>([]);
  const [resumeFiles, setResumeFiles] = useState<UploadedFileMeta[]>([]);

  const uid = currentUser?.id;

  useEffect(() => {
    let cancelled = false;
    if (!uid) return;
    (async () => {
      try {
        const db = await getDb();
        const snap = await getDoc(doc(db, 'teacher_applications', uid));
        if (!cancelled && snap.exists()) setData(snap.data() as DocData);
      } catch {
        // Hiding the prompt on a failed read beats breaking the dashboard.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [uid]);

  // Pre-load already-submitted documents so they can be kept, removed or
  // replaced (re-submission) rather than only filling gaps.
  useEffect(() => {
    if (!data) return;
    setIdFiles(filesOf((data.identity || {}).idDocuments));
    setAddressFiles(filesOf((data.identity || {}).addressDocuments));
    setDegreeFiles(filesOf((data.qualifications || {}).documents));
    setResumeFiles(filesOf((data.professional || {}).documents));
    // Only on first load of this application document.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.identity, data?.qualifications, data?.professional]);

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

  if (!loaded || !data || dismissed) return null;
  if (String(data.status || 'pending') !== 'pending') return null;

  const missing = computeMissing(data);
  const needs = (key: string) => missing.includes(key);
  const isComplete = missing.length === 0;

  const save = async () => {
    if (!uid) return;
    setError(null);
    setBusy(true);
    try {
      const identity = data.identity || {};
      const qualifications = data.qualifications || {};
      const professional = data.professional || {};
      const payroll = data.payroll || {};

      const updates: Record<string, unknown> = {};

      // Document sets: write the current state (kept + added − removed).
      // This is what makes re-submission/replacement work.
      if (!sameFiles(idFiles, filesOf(identity.idDocuments))) updates['identity.idDocuments'] = idFiles;
      if (!sameFiles(addressFiles, filesOf(identity.addressDocuments))) updates['identity.addressDocuments'] = addressFiles;
      if (!sameFiles(degreeFiles, filesOf(qualifications.documents))) updates['qualifications.documents'] = degreeFiles;
      if (!sameFiles(resumeFiles, filesOf(professional.documents))) {
        updates['professional.documents'] = resumeFiles;
        updates['professional.resumeProvided'] = resumeFiles.length > 0 || !!professional.resumeProvided;
      }

      if (needs('id-number') && idNumber.trim()) updates['identity.idNumberMasked'] = maskSensitive(idNumber.trim());
      if (needs('proof-of-address') && addressVerified) updates['identity.addressProofVerified'] = true;
      if (needs('teaching-certificate') && teachingCertificate.trim()) {
        updates['qualifications.teachingCertificate'] = teachingCertificate.trim();
      }
      if (needs('background-check-consent') && backgroundConsent) updates['backgroundCheck.consented'] = true;
      if (needs('tax-id') && taxId.trim()) updates['payroll.taxIdMasked'] = maskSensitive(taxId.trim());
      if (needs('banking-details') && bankDetails.trim()) updates['payroll.bankProvided'] = true;

      if (Object.keys(updates).length === 0) {
        setError('No changes to save yet — add a detail, or upload/remove a document first.');
        setBusy(false);
        return;
      }

      // Recompute what remains so the stored flag stays truthful.
      const remaining = teacherMissingItems({
        idNumber: String(updates['identity.idNumberMasked'] || identity.idNumberMasked || ''),
        addressVerified: !!updates['identity.addressProofVerified'] || !!identity.addressProofVerified,
        teachingCertificate: String(updates['qualifications.teachingCertificate'] || qualifications.teachingCertificate || ''),
        backgroundCheckConsent: !!updates['backgroundCheck.consented'] || !!(data.backgroundCheck || {}).consented,
        taxId: String(updates['payroll.taxIdMasked'] || payroll.taxIdMasked || ''),
        bankDetails: updates['payroll.bankProvided'] || payroll.bankProvided ? 'provided' : '',
        uploadCounts: {
          teacherIdDoc: idFiles.length,
          addressDoc: addressFiles.length,
          teacherDegreeDocs: degreeFiles.length,
          teacherResume: resumeFiles.length,
        },
      });
      updates.missingItems = remaining;
      updates.profileComplete = remaining.length === 0;
      updates.updatedAt = serverTimestamp();

      const db = await getDb();
      await updateDoc(doc(db, 'teacher_applications', uid), updates);
      setDone(true);
    } catch {
      setError('Your details could not be saved. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <BentoCard eyebrow="Application" title="Complete your teaching application" icon={<ShieldCheck size={16} className="text-[#15803D]" />} className="lg:col-span-4">
        <p className="flex items-center gap-2 text-sm text-[#166534]">
          <ShieldCheck size={16} className="shrink-0" /> Saved — thank you. Admissions can now finish reviewing your application.
        </p>
      </BentoCard>
    );
  }

  return (
    <BentoCard
      accent="yellow"
      eyebrow="Application"
      title="Complete your teaching application"
      icon={<ClipboardList size={16} className="text-[#92400E]" />}
      className="lg:col-span-4"
      action={
        <button type="button" onClick={() => setDismissed(true)} className="text-[11px] font-bold uppercase tracking-widest text-[#92400E] underline underline-offset-2">
          Remind me later
        </button>
      }
    >
      {isComplete ? (
        <p className="text-xs leading-relaxed text-[#92400E]">
          All your documents are in. You can still replace any file below if you uploaded the wrong scan or a clearer copy —
          remove the old file, upload the new one, then save. Nothing here changes your application status.
        </p>
      ) : (
        <p className="text-xs leading-relaxed text-[#92400E]">
          Your application is saved as pending. Add the {missing.length} outstanding item{missing.length === 1 ? '' : 's'} below
          ({missing.map((k) => missingItemLabel('teacher', k)).join(', ')}) so admissions can verify and approve it.
          You can also replace any document you already uploaded. Nothing here changes your application status.
        </p>
      )}

      <div className="mt-3 space-y-3">
        {needs('id-number') && (
          <div className="space-y-1.5">
            <label className={label} htmlFor="tc-idnumber">Government ID number</label>
            <Input id="tc-idnumber" placeholder="8801235111088" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
            <p className="text-[11px] text-neutral-500">Stored masked (**** + last 3) under POPIA.</p>
          </div>
        )}

        <FileUpload
          label="Government-issued photo ID"
          hint="JPG, PNG, WebP or PDF, max 10 MB. On a phone you can take a photo or pick from your gallery. Remove/replace any earlier upload below."
          uploaded={idFiles}
          uploadFile={uploadNow}
          onUploaded={setIdFiles}
        />

        <FileUpload
          label="Proof of address (utility bill / lease, ≤ 3 months)"
          hint="Upload now, then confirm below if asked. Verification needs it before approval."
          uploaded={addressFiles}
          uploadFile={uploadNow}
          onUploaded={setAddressFiles}
        />
        {needs('proof-of-address') && (
          <label className="flex items-start gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={addressVerified}
              onChange={(e) => setAddressVerified(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--color-t4c-green)]"
            />
            <span>I confirm proof of address (utility bill / lease, ≤ 3 months old) is provided</span>
          </label>
        )}

        <FileUpload
          label="Degree / certificate scans"
          multiple
          hint="JPG, PNG, WebP or PDF, max 10 MB each. Remove/replace any earlier upload below."
          uploaded={degreeFiles}
          uploadFile={uploadNow}
          onUploaded={setDegreeFiles}
        />

        {needs('teaching-certificate') && (
          <div className="space-y-1.5">
            <label className={label} htmlFor="tc-cert">Teaching certificate / professional license</label>
            <Input id="tc-cert" placeholder="SACE Registration No. / PGCE" value={teachingCertificate} onChange={(e) => setTeachingCertificate(e.target.value)} />
          </div>
        )}
        {needs('background-check-consent') && (
          <label className="flex items-start gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={backgroundConsent}
              onChange={(e) => setBackgroundConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--color-t4c-green)]"
            />
            <span>I consent to a <strong>criminal record / police check</strong> for child safety clearance</span>
          </label>
        )}

        <FileUpload
          label="Detailed resume / CV"
          hint="JPG, PNG, WebP or PDF, max 10 MB. Remove/replace any earlier upload below."
          uploaded={resumeFiles}
          uploadFile={uploadNow}
          onUploaded={setResumeFiles}
        />

        {needs('tax-id') && (
          <div className="space-y-1.5">
            <label className={label} htmlFor="tc-tax">Tax identification number <span className="font-normal text-neutral-500">(needed at first payout)</span></label>
            <Input id="tc-tax" placeholder="1234567890" value={taxId} onChange={(e) => setTaxId(e.target.value)} />
            <p className="text-[11px] text-neutral-500">Stored masked (**** + last 3).</p>
          </div>
        )}
        {needs('banking-details') && (
          <div className="space-y-1.5">
            <label className={label} htmlFor="tc-bank">Banking details (payroll) <span className="font-normal text-neutral-500">(needed at first payout)</span></label>
            <Input id="tc-bank" placeholder="Bank • Account • Branch code" value={bankDetails} onChange={(e) => setBankDetails(e.target.value)} />
            <p className="text-[11px] text-neutral-500">Only a “provided” flag is stored here — raw details go to encrypted payroll, not the app.</p>
          </div>
        )}
      </div>

      {error && (
        <p className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#991B1B]">{error}</p>
      )}

      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--color-t4c-black)] px-5 py-2 text-[11px] font-bold uppercase tracking-widest text-white transition-colors hover:brightness-110 disabled:opacity-60"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
        {busy ? 'Saving…' : isComplete ? 'Save documents' : 'Save and continue application'}
      </button>
    </BentoCard>
  );
};
