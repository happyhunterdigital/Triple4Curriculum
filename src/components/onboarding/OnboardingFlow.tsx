import React, { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion, AnimatePresence } from 'framer-motion';
import {
  GraduationCap, Users, CheckCircle2, ArrowRight, ArrowLeft, ShieldCheck,
  FileText, CreditCard, Award, Briefcase, Landmark, Upload, User, Eye, EyeOff
} from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Card } from '../ui/card';
import { FileUpload, type UploadedFileMeta } from '../ui/FileUpload';
import { auth, getDb, getStorageClient } from '../../lib/firebase';
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, sendEmailVerification,
  GoogleAuthProvider, signInWithPopup, type User as FbUser
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { clearDownloadToken, documentUploadMetadata } from '../../lib/storage';
import { replaceStudentDocuments } from '../../lib/studentDocuments';
import { createPayfastCheckout, payfastErrorMessage, submitPayfastCheckout } from '../../lib/payfast';
import { eftReference } from '../../lib/eft';
import { EftDetails } from '../EftDetails';
import {
  isMinorFromDob, learnerMissingItems, minutesLeft, sanitizeDraftValues, teacherMissingItems,
} from '../../lib/onboardingProgress';

const PHASES = [
  { id: 'Foundation', label: 'Foundation', grades: 'Grade R-3', desc: 'Playful, sensory, movement', icon: '🧸' },
  { id: 'Intermediate', label: 'Intermediate', grades: 'Grade 4-6', desc: 'Core mastery & inquiry', icon: '📚' },
  { id: 'Senior', label: 'Senior', grades: 'Grade 7-9', desc: 'Depth & subject choice', icon: '📖' },
  { id: 'FET', label: 'FET', grades: 'Grade 10-12', desc: 'Cambridge Grade 12 finals', icon: '🎓' },
];
const TOTAL_STEPS = 6;

/** On-device draft for Save & Resume. Sensitive fields are stripped before
 *  saving (see sanitizeDraftValues) and the draft expires after 30 days. */
const DRAFT_KEY = 't4c-onboarding-draft-v1';
const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface OnboardingDraft {
  values: Record<string, unknown>;
  step: number;
  savedAt: number;
}

function loadDraft(): OnboardingDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OnboardingDraft;
    if (!parsed || typeof parsed !== 'object' || !parsed.values || !parsed.savedAt) return null;
    if (Date.now() - parsed.savedAt > DRAFT_TTL_MS) {
      localStorage.removeItem(DRAFT_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearDraft() {
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* private mode */ }
}

/** Compact read-only phase card used on later steps (phase is chosen in step 2). */
function PhaseSummary({ phaseId, onChange }: { phaseId?: string; onChange: () => void }) {
  const phase = PHASES.find((p) => p.id === phaseId);
  return (
    <div className="rounded-[12px] border border-[#E2E8F0] bg-[var(--color-canvas-soft)] px-4 py-3 flex items-center gap-3">
      <span className="text-xl">{phase?.icon ?? '🎓'}</span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">
          {phase ? `${phase.label} · ${phase.grades}` : 'No phase selected'}
        </span>
        <span className="block text-xs text-neutral-600">{phase?.desc ?? 'Choose a phase in step 2.'}</span>
      </span>
      <button type="button" onClick={onChange} className="ml-auto shrink-0 text-xs font-bold text-[var(--color-t4c-green)] underline underline-offset-2">
        Change
      </button>
    </div>
  );
}

const registrationSchema = z.object({
  role: z.enum(['learner', 'teacher']).optional(),
  department: z.string().optional(),
  name: z.string().optional(),
  email: z.string().optional(),
  password: z.string().optional(),
  // Learner - Personal. Guardian requirement is derived from DOB (isMinorFromDob),
  // never self-declared — a minor cannot forget to tick the box.
  dob: z.string().optional(),
  homeAddress: z.string().optional(),
  guardianName: z.string().optional(),
  guardianContact: z.string().optional(),
  // Learner - Academic + Legal
  previousSchool: z.string().optional(),
  lastGrade: z.string().optional(),
  agreeConduct: z.boolean().optional(),
  agreePrivacy: z.boolean().optional(),
  agreeTerms: z.boolean().optional(),
  // Spam honeypot — must stay empty (bots fill it).
  companyWebsite: z.string().optional(),
  // Learner - Payment
  paymentMethod: z.string().optional(),
  paymentPlan: z.string().optional(),
  payerName: z.string().optional(),
  /** Learner chose to pay now (PayFast hand-off) vs pay later from the dashboard. */
  payNow: z.boolean().optional(),
  // Teacher - Identity
  idType: z.string().optional(),
  idNumber: z.string().optional(),
  addressVerified: z.boolean().optional(),
  // Teacher - Qualifications + Background
  highestDegree: z.string().optional(),
  degreeField: z.string().optional(),
  teachingCertificate: z.string().optional(),
  teachingPhase: z.string().optional(),
  backgroundCheckConsent: z.boolean().optional(),
  // Teacher - Professional + Financial
  yearsExperience: z.string().optional(),
  referenceContact: z.string().optional(),
  taxId: z.string().optional(),
  bankDetails: z.string().optional(),
});

type FormValues = z.infer<typeof registrationSchema>;

const mask = (v?: string, keep = 3) => (v && v.length > keep ? '****' + v.slice(-keep) : v || '');

export const OnboardingFlow: React.FC = () => {
  useEffect(() => { document.title = 'Apply / Sign in: Triple 4 Curriculum Online School'; }, []);
  // Restore a previous draft (Save & Resume) before first render.
  const [initialDraft] = useState<OnboardingDraft | null>(loadDraft);
  const [step, setStep] = useState(() => {
    const s = initialDraft?.step ?? 1;
    return Number.isFinite(s) ? Math.min(TOTAL_STEPS, Math.max(1, s)) : 1;
  });
  const [completed, setCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payfastError, setPayfastError] = useState<string | null>(null);
  const [googleUser, setGoogleUser] = useState<FbUser | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [avatarError, setAvatarError] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(initialDraft?.savedAt ?? null);

  // ── Real file upload state (Firebase Storage) ──
  const [uploads, setUploads] = useState<Record<string, UploadedFileMeta[]>>({
    teacherIdDoc: [], addressDoc: [], teacherDegreeDocs: [],
    learnerTranscripts: [], scholarshipDoc: [], eftProof: [], teacherResume: [],
  });
  const [uploadErrors, setUploadErrors] = useState<Record<string, string | undefined>>({});

  // Documents are stashed locally and uploaded only after the account exists
  // (in onSubmit). Uploading mid-flow silently failed for email sign-ups —
  // there was no signed-in uid until submit — and blocked mobile users.
  const pendingFiles = useRef(new Map<string, File>());
  const pendingKey = (meta: { name: string; size: number; type: string }) =>
    `${meta.name}:${meta.size}:${meta.type}`;

  const stashUpload = async (file: File): Promise<UploadedFileMeta> => {
    const meta = { name: file.name, size: file.size, type: file.type };
    pendingFiles.current.set(pendingKey(meta), file);
    return { path: `local/${pendingKey(meta)}`, ...meta };
  };

  /** Upload every stashed file for a slot; failures are skipped (the item is
   *  flagged in missingItems instead of blocking registration). */
  const resolveUploads = async (uid: string, storage: Awaited<ReturnType<typeof getStorageClient>>, key: string): Promise<UploadedFileMeta[]> => {
    const out: UploadedFileMeta[] = [];
    for (const meta of uploads[key] || []) {
      const file = pendingFiles.current.get(pendingKey(meta));
      if (!file) continue;
      try {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `registrations/${uid}/${Date.now()}_${safeName}`;
        const storageRef = ref(storage, path);
        await uploadBytes(storageRef, file, documentUploadMetadata(file));
        // Path only: no permanent download URL goes into the ledger.
        await clearDownloadToken(storageRef);
        out.push({ path, name: file.name, size: file.size, type: file.type, downloadURL: '' });
      } catch {
        // Deferred, not fatal: admissions can request the document later.
      }
    }
    return out;
  };

  const makeUploadHandler = (key: string) => ({
    onUploaded: (files: UploadedFileMeta[]) => {
      setUploads(prev => ({ ...prev, [key]: files }));
      setUploadErrors(prev => ({ ...prev, [key]: undefined }));
    },
    uploaded: uploads[key] || [],
    uploadFile: stashUpload,
    error: uploadErrors[key],
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(registrationSchema),
    defaultValues: {
      role: undefined, department: '', name: '', email: '', password: '',
      dob: '', homeAddress: '', guardianName: '', guardianContact: '',
      previousSchool: '', lastGrade: '', agreeConduct: false, agreePrivacy: false, agreeTerms: false,
      companyWebsite: '',
      // Pay later is the default: payment is collected just-in-time from the
      // dashboard (TuitionPaymentCard), not forced before the learner sees value.
      paymentMethod: 'tuition', payerName: '', paymentPlan: 'monthly', payNow: false,
      idType: 'national_id', idNumber: '', addressVerified: false,
      highestDegree: '', degreeField: '', teachingCertificate: '', teachingPhase: '', backgroundCheckConsent: false,
      yearsExperience: '', referenceContact: '', taxId: '', bankDetails: '',
      // Resume the saved draft (sensitive fields were stripped before saving).
      ...(initialDraft?.values ?? {}),
    },
    mode: 'onChange',
  });

  const role = form.watch('role');
  const dept = form.watch('department');
  const dob = form.watch('dob');
  const derivedMinor = isMinorFromDob(dob);

  // Save & Resume: persist a sanitised draft (debounced) on every change and
  // step move. Draft is cleared only after a successful registration.
  useEffect(() => {
    if (completed) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = form.watch(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          const draft: OnboardingDraft = {
            values: sanitizeDraftValues(form.getValues() as Record<string, unknown>) as Record<string, unknown>,
            step,
            savedAt: Date.now(),
          };
          localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
          setDraftSavedAt(draft.savedAt);
        } catch { /* storage unavailable (private mode) — flow still works */ }
      }, 400);
    });
    return () => { sub.unsubscribe(); if (timer) clearTimeout(timer); };
  }, [form, step, completed]);

  const setErr = (field: keyof FormValues, msg: string) => form.setError(field, { message: msg } as never);

  const next = async () => {
    setError(null);
    const v = form.getValues();
    let valid = true;

    if (step === 1 && !v.role) valid = false;
    if (step === 2 && !v.department) valid = false;
    if (step === 3 && !googleUser) {
      if (!v.name || v.name.length < 2) { setErr('name', 'Name is required'); valid = false; }
      if (!v.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) { setErr('email', 'Invalid email'); valid = false; }
      if (!v.password || v.password.length < 6) { setErr('password', 'Min 6 characters'); valid = false; }
    }

    // Step 4 is largely deferrable (just-in-time): DOB/address/ID can be
    // completed later. The one hard rule is safeguarding — a DOB under 18
    // always requires guardian details before continuing.
    if (step === 4 && role === 'learner') {
      if (v.dob && isMinorFromDob(v.dob) === null) { setErr('dob', 'Enter a valid date of birth'); valid = false; }
      if (v.homeAddress && v.homeAddress.length < 5) { setErr('homeAddress', 'Home address looks too short'); valid = false; }
      if (derivedMinor) {
        if (!v.guardianName || v.guardianName.length < 2) { setErr('guardianName', 'Guardian name required for minors'); valid = false; }
        if (!v.guardianContact || v.guardianContact.length < 5) { setErr('guardianContact', 'Guardian contact required'); valid = false; }
      }
    }
    if (step === 4 && role === 'teacher') {
      if (v.idNumber && v.idNumber.length < 4) { setErr('idNumber', 'ID number looks too short'); valid = false; }
    }

    // Agreements stay required (POPIA/legal basis); previous school and
    // transcripts are deferrable — admissions requests them just-in-time.
    if (step === 5 && role === 'learner') {
      if (!v.agreeConduct) { setErr('agreeConduct', 'Code of conduct must be accepted'); valid = false; }
      if (!v.agreePrivacy) { setErr('agreePrivacy', 'Privacy policy must be accepted'); valid = false; }
      if (!v.agreeTerms) { setErr('agreeTerms', 'Terms of Service must be accepted'); valid = false; }
    }
    if (step === 5 && role === 'teacher') {
      if (!v.highestDegree || v.highestDegree.length < 2) { setErr('highestDegree', 'Highest degree required'); valid = false; }
      if (!v.degreeField || v.degreeField.length < 2) { setErr('degreeField', 'Field of study required'); valid = false; }
      if (!v.teachingPhase) { setErr('teachingPhase', 'Teaching phase is required'); valid = false; }
      // Teaching certificate number + background-check consent are collected
      // just-in-time before approval — flagged in missingItems, never blocking.
    }

    // Step 6: nothing is hard-required beyond the core application. Payment
    // method/plan and payer default sensibly; teacher tax + banking move to
    // first payout (just-in-time) and are flagged in missingItems.
    if (step === 6 && role === 'teacher') {
      if (!v.yearsExperience) { setErr('yearsExperience', 'Years of experience required'); valid = false; }
      if (!v.referenceContact || v.referenceContact.length < 5) { setErr('referenceContact', 'Verified reference contact required'); valid = false; }
    }

    if (valid) setStep(s => Math.min(TOTAL_STEPS, s + 1));
  };
  const back = () => setStep(s => Math.max(1, s - 1));

  /** Skip the deferrable step 4 (identity/personal details). Safeguarding
   *  still applies: a minor DOB cannot be skipped past without guardian details. */
  const skipStep = async () => {
    setError(null);
    const v = form.getValues();
    if (step === 4 && role === 'learner' && derivedMinor) {
      let valid = true;
      if (!v.guardianName || v.guardianName.length < 2) { setErr('guardianName', 'Guardian name required for minors'); valid = false; }
      if (!v.guardianContact || v.guardianContact.length < 5) { setErr('guardianContact', 'Guardian contact required'); valid = false; }
      if (!valid) return;
    }
    setStep(s => Math.min(TOTAL_STEPS, s + 1));
  };

  const onAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/.test(file.type)) {
      setAvatarError('Choose a JPG, PNG or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('Image must be 5 MB or smaller.');
      return;
    }
    setAvatarError('');
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const clearAvatar = () => {
    setAvatarFile(null);
    setAvatarPreview('');
    setAvatarError('');
  };

  const handleGoogle = async () => {
    if (!form.getValues('role')) { setErr('role', 'Select a role first'); return; }
    if (!form.getValues('department')) { setError('Select a department first (Step 2)'); setStep(2); return; }
    setError(null);
    setSubmitting(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      setGoogleUser(cred.user);
      if (!form.getValues('name')) form.setValue('name', cred.user.displayName || cred.user.email?.split('@')[0] || '');
      if (!form.getValues('email')) form.setValue('email', cred.user.email || '');
      setStep(4);
    } catch (e: unknown) {
      const code = (e as { code?: string })?.code || '';
      const msg = e instanceof Error ? e.message : 'Google sign-in failed';
      if (code === 'auth/unauthorized-domain') {
        setError('Google sign-in is not authorised for this domain yet. Please use email registration or contact support@triple4c.com.');
      } else if (code === 'auth/popup-blocked') {
        setError('Popup blocked - allow popups for triple4c.com and retry.');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Sign-in cancelled. Try again when ready.');
      } else {
        setError(msg.includes('popup') ? 'Popup blocked - allow popups and retry' : msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmit = async (data: FormValues) => {
    if (!data.role || !data.department) return;
    // Honeypot: bots fill hidden fields — reject silently as spam.
    if (data.companyWebsite && data.companyWebsite.trim() !== '') {
      setError('Submission flagged as spam. Please contact support@triple4c.com if this is a mistake.');
      return;
    }
    setError(null);
    setPayfastError(null);
    setSubmitting(true);
    const [db, storage] = await Promise.all([getDb(), getStorageClient()]);
    try {
      // Reuse an already-signed-in session when it matches the submitted email.
      // This is the common retry case: the account was created but the profile
      // write failed, or the page was reloaded before registration finished.
      let fbUser: FbUser | null = googleUser;
      if (!fbUser) {
        const active = auth.currentUser;
        if (active && (active.email || '').toLowerCase() === (data.email || '').toLowerCase()) {
          fbUser = active;
        }
      }

      if (!fbUser) {
        try {
          const cred = await createUserWithEmailAndPassword(auth, data.email!, data.password!);
          await updateProfile(cred.user, { displayName: data.name });
          // Transactional registration email. Firebase sends it with its own
          // sender, so delivery never depends on the branded Resend domain.
          // Best-effort: a failed send must never block the application.
          void sendEmailVerification(cred.user).catch(() => {});
          fbUser = cred.user;
        } catch (e) {
          const code = (e as { code?: string })?.code || '';
          if (code !== 'auth/email-already-in-use') throw e;

          // The address already has an account, usually from a previous,
          // partially completed application. Sign in with the password just
          // entered and finish saving the application instead of dead-ending.
          try {
            const cred = await signInWithEmailAndPassword(auth, data.email!, data.password!);
            fbUser = cred.user;
            if (!cred.user.displayName && data.name) {
              await updateProfile(cred.user, { displayName: data.name });
            }
          } catch (signInError) {
            const signInCode = (signInError as { code?: string })?.code || '';
            if (['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials'].includes(signInCode)) {
              throw new Error(
                'This email is already registered. If you started an application before, enter the same password you used then - or choose "Continue with Google" if that is how you signed up. Still stuck? Email support@triple4c.com.'
              );
            }
            if (signInCode === 'auth/too-many-requests') {
              throw new Error('Too many attempts. Please wait a few minutes and try again.');
            }
            throw signInError;
          }
        }
      }

      if (!fbUser) throw new Error('Could not start your account. Please retry.');

      // Returning applicant? Their record already exists — never overwrite it
      // with a fresh application, and short-circuit BEFORE uploading anything
      // (re-uploaded files would be orphaned). The dashboard completion
      // prompts handle any missing items for learners and teachers alike.
      const profileCollection = data.role === 'learner' ? 'students' : 'teacher_applications';
      const existingProfile = await getDoc(doc(db, profileCollection, fbUser.uid));
      if (existingProfile.exists()) {
        clearDraft();
        window.location.assign('/dashboard');
        return;
      }

      // Optional professional profile photo — uploaded after the account exists
      // so the path can be scoped to the uid (storage.rules: avatars/{uid}/...).
      let avatarUrl = fbUser.photoURL || googleUser?.photoURL || '';
      if (avatarFile) {
        try {
          const safeName = avatarFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const avatarRef = ref(storage, `avatars/${fbUser.uid}/${Date.now()}_${safeName}`);
          await uploadBytes(avatarRef, avatarFile, { contentType: avatarFile.type });
          avatarUrl = await getDownloadURL(avatarRef);
          await updateProfile(fbUser, { photoURL: avatarUrl }).catch(() => {});
        } catch {
          // Never block registration because a photo could not be stored.
          avatarUrl = fbUser.photoURL || googleUser?.photoURL || '';
        }
      }

      const provider = fbUser.providerData?.some((p) => p.providerId === 'google.com') ? 'google' : 'email';

      // Upload any documents stashed during the flow (now that the account
      // exists). Resolved metas replace the local placeholders everywhere below.
      const uploadKeys = ['teacherIdDoc', 'addressDoc', 'teacherDegreeDocs', 'learnerTranscripts', 'scholarshipDoc', 'eftProof', 'teacherResume'];
      const resolvedUploads: Record<string, UploadedFileMeta[]> = {};
      for (const key of uploadKeys) {
        resolvedUploads[key] = await resolveUploads(fbUser.uid, storage, key);
      }
      const uploadCounts = Object.fromEntries(uploadKeys.map(k => [k, (resolvedUploads[k] || []).length]));

      const base = {
        uid: fbUser.uid, role: data.role, department: data.department,
        name: data.name || fbUser.displayName || fbUser.email, email: data.email || fbUser.email,
        photoURL: avatarUrl || '', avatarUrl: avatarUrl || '',
        provider, createdAt: serverTimestamp(),
      };

      const fileMetas = (key: string) => (resolvedUploads[key] || []).map(f => ({ path: f.path, name: f.name, size: f.size, type: f.type, downloadURL: (f as any).downloadURL || '' }));

      // Guardian status is derived from DOB — never from a self-declared tick.
      const learnerIsMinor = isMinorFromDob(data.dob) ?? false;
      const learnerMissing = learnerMissingItems({
        dob: data.dob, homeAddress: data.homeAddress, previousSchool: data.previousSchool,
        paymentMethod: data.paymentMethod, uploadCounts,
      });
      const teacherMissing = teacherMissingItems({
        idNumber: data.idNumber, addressVerified: data.addressVerified,
        teachingCertificate: data.teachingCertificate,
        backgroundCheckConsent: data.backgroundCheckConsent,
        taxId: data.taxId, bankDetails: data.bankDetails, uploadCounts,
      });

      if (data.role === 'learner') {
        await setDoc(doc(db, 'students', fbUser.uid), {
          ...base,
          personal: {
            dob: data.dob || '', homeAddress: data.homeAddress || '',
            isMinor: learnerIsMinor,
            guardian: learnerIsMinor ? { name: data.guardianName || '', contact: data.guardianContact || '', consentGiven: true } : null,
          },
          academic: {
            previousSchool: data.previousSchool || '', lastGrade: data.lastGrade || '',
            transcriptsProvided: uploadCounts.learnerTranscripts > 0,
            documents: [],
          },
          legal: {
            codeOfConductAccepted: !!data.agreeConduct,
            privacyPolicyAccepted: !!data.agreePrivacy,
            termsAccepted: !!data.agreeTerms,
            popiaCompliant: true,
          },
          payment: {
            method: data.paymentMethod || 'tuition',
            // Payer defaults to guardian/learner when skipped — invoicing
            // never blocks on this field; it can be corrected on the dashboard.
            payerName: data.payerName || data.guardianName || data.name || '',
            status: data.paymentMethod === 'scholarship' ? 'scholarship_pending_verification' : 'invoice_pending',
            // Collected for invoicing/PayFast reconciliation; PayFast also stores
            // it on payments/{id}, but the registration should not lose it.
            plan: data.paymentPlan || 'monthly',
            documents: [],
            // EFT stays invoice_pending until staff verify the uploaded proof.
            ...(data.paymentMethod === 'eft' ? {
              eft: {
                reference: eftReference(fbUser.uid),
                documents: [],
                submittedAt: serverTimestamp(),
              },
            } : {}),
          },
          enrollmentStatus: 'active', level: 'NQF-8',
          // Progressive profiling: deferred items are flagged, not blocking.
          // The dashboard prompts the learner to complete them just-in-time.
          missingItems: learnerMissing,
          profileComplete: learnerMissing.length === 0,
        });

        // Document metadata lives in a restricted subcollection, never on the
        // staff-readable learner record (teachers must not reach document URLs).
        await replaceStudentDocuments(fbUser.uid, 'academic', fileMetas('learnerTranscripts'));
        await replaceStudentDocuments(fbUser.uid, 'scholarship', fileMetas('scholarshipDoc'));
        if (data.paymentMethod === 'eft') {
          await replaceStudentDocuments(fbUser.uid, 'eft', fileMetas('eftProof'));
        }
      } else {
        // Educator sign-up is an APPLICATION, not immediate provisioning.
        // Staff claims/profiles are created by an admin after verification.
        await setDoc(doc(db, 'teacher_applications', fbUser.uid), {
          ...base,
          status: 'pending',
          submittedAt: serverTimestamp(),
          identity: {
            idType: data.idType || 'national_id',
            idNumberMasked: mask(data.idNumber),
            addressProofVerified: !!data.addressVerified,
            idDocuments: fileMetas('teacherIdDoc'),
            addressDocuments: fileMetas('addressDoc'),
          },
          qualifications: {
            highestDegree: data.highestDegree || '', degreeField: data.degreeField || '',
            teachingCertificate: data.teachingCertificate || '',
            teachingPhase: data.teachingPhase || '',
            documents: fileMetas('teacherDegreeDocs'),
          },
          backgroundCheck: { consented: !!data.backgroundCheckConsent, status: 'clearance_pending' },
          professional: {
            yearsExperience: data.yearsExperience || '',
            referenceContact: data.referenceContact || '',
            resumeProvided: uploadCounts.teacherResume > 0,
            documents: fileMetas('teacherResume'),
          },
          payroll: {
            taxIdMasked: mask(data.taxId),
            bankProvided: !!data.bankDetails,
          },
          verificationStatus: 'pending',
          // Deferred verification/payroll items flagged for admin follow-up.
          missingItems: teacherMissing,
          profileComplete: teacherMissing.length === 0,
        });
      }

      // Never rewrite `role` on an existing user document: the rules only allow
      // an update that keeps the stored role, so forcing role:'learner' here
      // made every returning (or staff) account fail with permission-denied -
      // before the PayFast hand-off ever ran. Role is only set on create.
      const userRef = doc(db, 'users', fbUser.uid);
      const existingUser = await getDoc(userRef);
      const userFields: Record<string, unknown> = {
        uid: fbUser.uid, name: base.name, email: base.email,
        avatarUrl: base.avatarUrl, photoURL: base.photoURL,
        departmentId: data.department || '', provider,
        privacyPolicyAccepted: true, codeOfConductAccepted: true, termsAccepted: true,
        updatedAt: serverTimestamp(),
      };
      if (!existingUser.exists()) {
        // Self-service sign-up is always a learner until an admin grants a
        // staff claim; the role field must match the rules (role == 'learner').
        userFields.role = 'learner';
        userFields.createdAt = serverTimestamp();
      }
      await setDoc(userRef, userFields, { merge: true });

      // Tuition: hand off to PayFast ONLY when the learner explicitly chose
      // "pay now". Pay-later registrations stay invoice_pending and are
      // collected just-in-time from the dashboard (TuitionPaymentCard).
      // A failure here must be visible - silently finishing as "invoice pending"
      // is what made a blocked merchant account look like a broken button.
      if (data.role === 'learner' && (data.paymentMethod ?? 'tuition') === 'tuition' && data.payNow) {
        try {
          const checkout = await createPayfastCheckout({
            plan: data.paymentPlan === 'annual' ? 'annual' : 'monthly',
            phase: data.department,
          });
          clearDraft();
          submitPayfastCheckout(checkout);
          return;
        } catch (payfastError) {
          setPayfastError(payfastErrorMessage(payfastError));
        }
      }

      clearDraft();
      setCompleted(true);
    } catch (e: unknown) {
      const code = (e as { code?: string })?.code || '';
      const messages: Record<string, string> = {
        'auth/weak-password': 'Choose a password with at least 6 characters.',
        'auth/invalid-email': 'Enter a valid email address.',
        'auth/network-request-failed': 'Network problem - check your connection and try again.',
        'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
        'permission-denied': 'Your account was created, but your application could not be saved. Press "Complete registration" again to finish it.',
      };
      const msg = messages[code] || (e instanceof Error ? e.message : 'Registration failed. Please retry.');
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const label = 'text-xs font-medium';
  const errText = 'text-xs text-rose-600';

  return (
    <div className="w-full max-w-[680px] mx-auto px-3 xs:px-4 py-6 xs:py-8 sm:py-12">
      {/* Progress: step + % + time estimate + save indicator, dots and bar */}
      <div className="mb-6 xs:mb-8 space-y-3 xs:space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-[10px] xs:text-[11px] uppercase tracking-widest text-neutral-500">
            Step {completed ? TOTAL_STEPS : step} of {TOTAL_STEPS} · {completed ? 100 : Math.round(step / TOTAL_STEPS * 100)}%
            {!completed && minutesLeft(step, TOTAL_STEPS) > 0 && ` · ~${minutesLeft(step, TOTAL_STEPS)} min left`}
            {' '}- {role === 'teacher' ? 'Educator' : role === 'learner' ? 'Learner' : 'Academy'} Registration
          </p>
          {!completed && draftSavedAt && (
            <p className="shrink-0 text-[10px] xs:text-[11px] text-neutral-400 flex items-center gap-1" title="Your progress is saved on this device so you can close the tab and resume">
              <CheckCircle2 size={12} className="text-[var(--color-t4c-green)]" />
              Saved {new Date(draftSavedAt).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
          <div className="flex gap-1 xs:gap-1.5 shrink-0">
            {Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1).map(i => (
              <div key={i} className={`h-1.5 w-4 xs:w-6 sm:w-8 rounded-full transition-colors ${(completed || step >= i) ? 'bg-[var(--color-t4c-green)]' : 'bg-[#E2E8F0]'}`} />
            ))}
          </div>
        </div>
        <div className="h-1 w-full bg-[#E2E8F0] rounded-full overflow-hidden">
          <div className="h-full bg-[var(--color-t4c-green)] transition-all duration-300" style={{ width: `${(completed ? TOTAL_STEPS : step) / TOTAL_STEPS * 100}%` }} />
        </div>
      </div>

      <AnimatePresence mode="wait">
        {completed ? (
          <motion.div key="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center py-12 space-y-6">
            <div className="mx-auto w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <CheckCircle2 size={32} className="text-[var(--color-t4c-green)]" />
            </div>
            <div>
              <h1 className="text-[26px] sm:text-[28px] font-medium tracking-tight text-[var(--color-t4c-black)]" style={{ fontFamily: 'Playfair Display, serif' }}>Registration Received</h1>
              <p className="font-sans text-sm text-neutral-600 mt-2 max-w-md mx-auto">
                {role === 'teacher'
                  ? 'Your application, qualifications and background consent are logged. An administrator must verify them and grant staff access before you can enter the teaching workspace.'
                  : 'Your personal details, academic records, agreements and payment setup are logged. You will be routed to your learning dashboard.'}
              </p>
            </div>
            {payfastError && (
              <div className="mx-auto max-w-lg rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left">
                <p className="text-xs font-semibold text-amber-900">Payment could not start</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">{payfastError}</p>
                <p className="mt-2 text-[11px] leading-relaxed text-amber-700">
                  Your registration is saved. You can pay any time from your dashboard, or email
                  support@triple4c.com and we will send an invoice.
                </p>
              </div>
            )}
            {role === 'learner' && (form.getValues('paymentMethod') ?? '') === 'tuition' && !form.getValues('payNow') && (
              <div className="mx-auto max-w-lg rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left">
                <p className="text-xs font-semibold text-amber-900">Tuition payment deferred</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">
                  No payment was taken today. Your registration is saved as invoice pending —
                  pay securely any time from your dashboard, or email support@triple4c.com and
                  we will send an invoice.
                </p>
              </div>
            )}
            {role === 'learner' && (form.getValues('paymentMethod') ?? '') === 'eft' && (
              <div className="mx-auto max-w-lg rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-left">
                <p className="text-xs font-semibold text-emerald-900">Pay by EFT</p>
                <div className="mt-2">
                  <EftDetails compact showTitle={false} reference={eftReference(auth.currentUser?.uid || '')} />
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-emerald-800">
                  Your application is invoice pending until admissions verifies your proof of payment.
                  If you could not upload the slip, email it to admissions@triple4c.com with your reference.
                </p>
              </div>
            )}
            <Button onClick={() => { window.location.href = '/dashboard'; }}>Go to {role === 'teacher' ? 'Dashboard' : 'Dashboard'} <ArrowRight size={16} className="ml-2" /></Button>
            {role === 'learner' && (
              <p className="text-xs text-neutral-600">
                Registering siblings too? After this, use{' '}
                <a href="/register-child" className="font-bold text-[var(--color-t4c-green)] underline underline-offset-2">Register a Child</a>{' '}
                from your dashboard — each child gets their own login, managed from your one guardian account.
              </p>
            )}
          </motion.div>
        ) : (
          <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22 }}>
            {/* STEP 1 - Role */}
            {step === 1 && (
              <div className="space-y-4 xs:space-y-6">
                <div>
                  <h1 className="text-[22px] xs:text-[26px] sm:text-[32px] font-medium tracking-tight text-[var(--color-t4c-black)] leading-tight" style={{ fontFamily: 'Playfair Display, serif' }}>How are you joining the academy today?</h1>
                  <p className="font-sans text-xs xs:text-sm text-neutral-600 mt-2">One tap instantly advances - full registration differs by role.</p>
                </div>
                <ul className="space-y-1.5 text-xs xs:text-sm text-neutral-600">
                  {[
                    'Live classes capped at 16 learners - every child known by name',
                    'The 4-4-4 model: 4 days a week, 4 hours a day, 4 lessons a day',
                    'Grade R-12, following the Cambridge curriculum to final exams',
                  ].map(point => (
                    <li key={point} className="flex items-start gap-2">
                      <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[var(--color-t4c-green)]" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-neutral-500 flex items-center gap-1.5">
                  <ShieldCheck size={13} className="shrink-0 text-[var(--color-t4c-green)]" />
                  Takes a few minutes - and you can stop anytime: progress saves on this device, and documents can be added later from your dashboard.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 xs:gap-4">
                  {[
                    { id: 'learner', title: 'Learner', desc: 'Personal details • Guardian consent • Academic records • Agreements • Payment', icon: <GraduationCap size={28} /> },
                    { id: 'teacher', title: 'Teacher', desc: 'Identity verification • Qualifications • Background checks • History • Payroll', icon: <Users size={28} /> },
                  ].map(card => (
                    <Card key={card.id} onClick={() => { form.setValue('role', card.id as never, { shouldValidate: true }); setTimeout(next, 180); }}
                      className={`cursor-pointer p-5 sm:p-6 flex flex-col gap-4 hover:border-[var(--color-t4c-green)] transition-colors ${role === card.id ? 'border-[var(--color-t4c-green)] ring-1 ring-[var(--color-t4c-green)]' : ''}`}>
                      <div className={`w-10 h-10 rounded-[6px] flex items-center justify-center border ${role === card.id ? 'bg-[var(--color-t4c-green)] text-white border-[var(--color-t4c-green)]' : 'bg-[var(--color-canvas-soft)] border-[#E2E8F0] text-[var(--color-t4c-black)]'}`}>{card.icon}</div>
                      <div>
                        <p className="font-semibold text-base" style={{ fontFamily: 'Outfit, sans-serif' }}>{card.title}</p>
                        <p className="text-xs sm:text-sm text-neutral-600 mt-1 leading-relaxed">{card.desc}</p>
                      </div>
                    </Card>
                  ))}
                </div>
                {form.formState.errors.role && <p className={errText}>{form.formState.errors.role.message as string}</p>}
              </div>
            )}

            {/* STEP 2 - School phase (Foundation / Intermediate / Senior / FET) */}
            {step === 2 && (
              <div className="space-y-4 xs:space-y-6">
                <div>
                  <h1 className="text-[22px] xs:text-[26px] sm:text-[32px] font-medium tracking-tight leading-tight" style={{ fontFamily: 'Playfair Display, serif' }}>
                    {role === 'teacher' ? 'Which phase will you teach?' : 'Which phase are you applying for?'}
                  </h1>
                  <p className="text-xs xs:text-sm text-neutral-600 mt-2">Choose the grade band - you can change it later.</p>
                </div>
                <div className="space-y-2">
                  {PHASES.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={dept === p.id}
                      onClick={() => {
                        form.setValue('department', p.id, { shouldValidate: true });
                        form.setValue('lastGrade', p.id);
                        form.setValue('teachingPhase', p.id);
                      }}
                      className={`w-full text-left px-4 py-3.5 rounded-[12px] border flex items-center gap-3 transition-colors ${dept === p.id ? 'bg-[var(--color-t4c-black)] text-white border-[var(--color-t4c-black)]' : 'bg-white border-[#E2E8F0] hover:border-[var(--color-t4c-green)]'}`}
                    >
                      <span className="text-xl shrink-0">{p.icon}</span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-sm font-semibold">{p.label}</span>
                          <span className={`text-[11px] font-mono uppercase tracking-wider ${dept === p.id ? 'text-white/60' : 'text-neutral-500'}`}>{p.grades}</span>
                        </span>
                        <span className={`block text-xs mt-0.5 ${dept === p.id ? 'text-white/70' : 'text-neutral-600'}`}>{p.desc}</span>
                      </span>
                      {dept === p.id && <CheckCircle2 size={16} className="text-[var(--color-t4c-yellow)] shrink-0 ml-auto" />}
                    </button>
                  ))}
                </div>
                {form.formState.errors.department && <p className={errText}>{form.formState.errors.department.message as string}</p>}
                <div className="flex gap-3 pt-2">
                  <Button variant="outline" onClick={back} className="gap-2"><ArrowLeft size={16} /> Back</Button>
                  <Button onClick={next} className="ml-auto gap-2">Continue <ArrowRight size={16} /></Button>
                </div>
              </div>
            )}

            {/* STEP 3 - Account */}
            {step === 3 && (
              <div className="space-y-4 xs:space-y-6">
                <div>
                  <h1 className="text-[22px] xs:text-[26px] sm:text-[32px] font-medium tracking-tight leading-tight" style={{ fontFamily: 'Playfair Display, serif' }}>Create your account</h1>
                  <p className="text-xs xs:text-sm text-neutral-600 mt-2">Use your institutional email - or continue with Google.</p>
                </div>
                <button type="button" onClick={handleGoogle} disabled={submitting} className="w-full flex items-center justify-center gap-2 h-10 rounded-[6px] border border-[#E2E8F0] bg-white hover:bg-neutral-50 text-sm font-medium transition-colors disabled:opacity-50">
                  <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google logo" className="w-4 h-4" /> Continue with Google
                </button>
                <div className="flex items-center gap-3"><div className="h-px flex-1 bg-[#E2E8F0]" /><span className="text-[11px] text-neutral-400 uppercase tracking-widest">or</span><div className="h-px flex-1 bg-[#E2E8F0]" /></div>
                {googleUser && (
                  <div className="flex items-center gap-2 text-xs bg-emerald-50 border border-emerald-200 rounded-[6px] px-3 py-2">
                    <CheckCircle2 size={14} className="text-emerald-600" /> Signed in as {googleUser.email} - continue below.
                  </div>
                )}
                <div className="space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-[#E2E8F0] bg-[var(--color-canvas-soft)] flex items-center justify-center">
                      {avatarPreview ? (
                        <img src={avatarPreview} alt="Profile photo preview" className="h-full w-full object-cover" />
                      ) : (
                        <User size={22} className="text-neutral-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className={label}>
                        Professional profile photo <span className="font-normal text-neutral-500">(optional)</span>
                      </p>
                      <p className="text-[11px] leading-relaxed text-neutral-500">
                        Face clearly visible, plain background, no filters. JPG, PNG or WebP, max 5 MB.
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider hover:border-[var(--color-t4c-green)]">
                          {avatarPreview ? 'Change photo' : 'Upload photo'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={onAvatarChange}
                          />
                        </label>
                        {avatarPreview && (
                          <button
                            type="button"
                            onClick={clearAvatar}
                            className="text-[11px] font-bold uppercase tracking-wider text-rose-600 underline underline-offset-2"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      {avatarError && <p className="mt-1 text-[11px] text-rose-600">{avatarError}</p>}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className={label}>Full name</label>
                    <Input disabled={!!googleUser} placeholder="Sarah Student" {...form.register('name')} />
                    {form.formState.errors.name && <p className={errText}>{form.formState.errors.name.message as string}</p>}
                  </div>
                  <div className="space-y-2">
                    <label className={label}>Email</label>
                    <Input disabled={!!googleUser} placeholder="sarah@university.ac.za" {...form.register('email')} />
                    {form.formState.errors.email && <p className={errText}>{form.formState.errors.email.message as string}</p>}
                  </div>
                  {!googleUser && (
                    <div className="space-y-2">
                      <label className={label}>Password</label>
                      <div className="relative">
                        <Input
                          type={showPassword ? 'text' : 'password'}
                          placeholder="••••••••"
                          className="pr-10"
                          {...form.register('password')}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((visible) => !visible)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          title={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-500 hover:text-[var(--color-t4c-green)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-t4c-green)]"
                        >
                          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {form.formState.errors.password && <p className={errText}>{form.formState.errors.password.message as string}</p>}
                    </div>
                  )}
                </div>
                <div className="flex gap-3 pt-2">
                  <Button variant="outline" onClick={back} className="gap-2"><ArrowLeft size={16} /> Back</Button>
                  <Button onClick={next} className="ml-auto gap-2">Continue <ArrowRight size={16} /></Button>
                </div>
              </div>
            )}

            {/* STEP 4 - Learner: Personal Details / Teacher: Identity Verification */}
            {step === 4 && (
              <div className="space-y-4 xs:space-y-6">
                <div>
                  <h1 className="text-[22px] xs:text-[26px] sm:text-[32px] font-medium tracking-tight leading-tight" style={{ fontFamily: 'Playfair Display, serif' }}>
                    {role === 'teacher' ? 'Identity verification' : 'Personal details'}
                  </h1>
                  <p className="text-xs xs:text-sm text-neutral-600 mt-2">
                    {role === 'teacher' ? 'Government-issued photo ID and proof of address - POPIA protected.' : 'Date of birth, home address and guardian consent for minors.'}
                  </p>
                </div>

                {role === 'learner' ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className={label}>Full name</label>
                        <Input placeholder="Sarah Student" {...form.register('name')} />
                      </div>
                      <div className="space-y-2">
                        <label className={label}>Date of birth <span className="font-normal text-neutral-500">(can be added later)</span></label>
                        <Input type="date" {...form.register('dob')} />
                        {form.formState.errors.dob && <p className={errText}>{form.formState.errors.dob.message as string}</p>}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className={label}>Home address <span className="font-normal text-neutral-500">(can be added later)</span></label>
                      <Input placeholder="12 Main Road, Cape Town, 8001" {...form.register('homeAddress')} />
                      {form.formState.errors.homeAddress && <p className={errText}>{form.formState.errors.homeAddress.message as string}</p>}
                    </div>
                    <div className="space-y-2">
                      <label className={label}>Contact email</label>
                      <Input placeholder="sarah@university.ac.za" {...form.register('email')} />
                    </div>
                    {dob && derivedMinor && (
                      <p className="text-[11px] text-neutral-600 bg-[var(--color-canvas-soft)] border border-[#E2E8F0] rounded-[8px] px-3 py-2">
                        This date of birth shows the learner is under 18, so parent/guardian details are required below.
                      </p>
                    )}
                    {derivedMinor && (
                      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3 bg-[var(--color-canvas-soft)] border border-[#E2E8F0] rounded-[12px]">
                        <div className="space-y-2">
                          <label className={label}>Parent / legal guardian name</label>
                          <Input placeholder="Mrs. N. Khumalo" {...form.register('guardianName')} />
                          {form.formState.errors.guardianName && <p className={errText}>{form.formState.errors.guardianName.message as string}</p>}
                        </div>
                        <div className="space-y-2">
                          <label className={label}>Guardian contact</label>
                          <Input placeholder="+27 82 000 0000" {...form.register('guardianContact')} />
                          {form.formState.errors.guardianContact && <p className={errText}>{form.formState.errors.guardianContact.message as string}</p>}
                        </div>
                      </motion.div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-2 sm:col-span-1">
                        <label className={label}>ID type</label>
                        <select {...form.register('idType')} className="w-full h-10 rounded-[6px] border border-[#E2E8F0] bg-white px-3 text-sm focus:border-[var(--color-t4c-green)] focus:outline-none">
                          <option value="national_id">National ID</option>
                          <option value="passport">Passport</option>
                          <option value="drivers_license">Driver's License</option>
                        </select>
                      </div>
                      <div className="space-y-2 sm:col-span-2">
                        <label className={label}>ID number</label>
                        <Input placeholder="8801235111088" {...form.register('idNumber')} />
                        {form.formState.errors.idNumber && <p className={errText}>{form.formState.errors.idNumber.message as string}</p>}
                        <p className="text-[11px] text-neutral-400 flex items-center gap-1"><ShieldCheck size={12} /> Stored masked (****+last 3) under POPIA</p>
                      </div>
                    </div>
                    <FileUpload
                      label="Government-issued photo ID (optional now)"
                      hint="You can upload later - verification needs it before approval, and we will prompt you. Encrypted at rest, POPIA protected. On a phone you can take a photo or pick from your gallery."
                      {...makeUploadHandler('teacherIdDoc')}
                    />
                    {uploads.teacherIdDoc.length === 0 && <p className="text-[11px] text-neutral-500">Not uploaded yet - that's fine, add it when you're ready.</p>}
                    <div className="p-3 bg-[var(--color-canvas-soft)] border border-[#E2E8F0] rounded-[12px]">
                      <FileUpload
                        label="Proof of address (utility bill / lease, ≤ 3 months) - optional now"
                        hint="Speeds up verification; can be provided later before approval."
                        {...makeUploadHandler('addressDoc')}
                      />
                    </div>
                    <label className="flex items-start gap-2 text-xs font-medium cursor-pointer">
                      <input type="checkbox" {...form.register('addressVerified')} className="w-4 h-4 mt-0.5 accent-[var(--color-t4c-green)]" />
                      <span>I confirm proof of address (utility bill / lease, ≤ 3 months old) is provided</span>
                    </label>
                    {form.formState.errors.addressVerified && <p className={errText}>{form.formState.errors.addressVerified.message as string}</p>}
                  </div>
                )}
                <div className="flex flex-wrap gap-3 pt-2">
                  <Button variant="outline" onClick={back} className="gap-2"><ArrowLeft size={16} /> Back</Button>
                  <button type="button" onClick={skipStep} className="ml-auto text-xs font-bold text-neutral-600 underline underline-offset-2 hover:text-[var(--color-t4c-green)]">
                    Skip for now - complete later
                  </button>
                  <Button onClick={next} className="gap-2">Continue <ArrowRight size={16} /></Button>
                </div>
              </div>
            )}

            {/* STEP 5 - Learner: Academic + Legal / Teacher: Qualifications + Background */}
            {step === 5 && (
              <div className="space-y-4 xs:space-y-6">
                <div>
                  <h1 className="text-[22px] xs:text-[26px] sm:text-[32px] font-medium tracking-tight leading-tight" style={{ fontFamily: 'Playfair Display, serif' }}>
                    {role === 'teacher' ? 'Qualifications & background checks' : 'Academic records & legal agreements'}
                  </h1>
                  <p className="text-xs xs:text-sm text-neutral-600 mt-2">
                    {role === 'teacher' ? 'Degrees, teaching certificates and child-safety clearance.' : 'Past report cards, transcripts or placement results - then sign the agreements.'}
                  </p>
                </div>

                {role === 'learner' ? (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className={label}>Previous school <span className="font-normal text-neutral-500">(optional - no previous school? just skip)</span></label>
                      <Input placeholder="Western Cape High" {...form.register('previousSchool')} />
                      {form.formState.errors.previousSchool && <p className={errText}>{form.formState.errors.previousSchool.message as string}</p>}
                    </div>
                    <div className="space-y-2">
                      <label className={label}>Learner phase</label>
                      <PhaseSummary phaseId={dept} onChange={() => setStep(2)} />
                    </div>
                    <FileUpload
                      label="Report cards / transcripts / placement results (optional now)"
                      multiple
                      hint="Upload now or later from your dashboard - on a phone you can take photos of paper reports. Admissions may request them to finalise placement."
                      {...makeUploadHandler('learnerTranscripts')}
                    />
                    {uploads.learnerTranscripts.length === 0 && <p className="text-[11px] text-neutral-500">Not uploaded yet - that's fine, add them later from your dashboard.</p>}
                    <div className="space-y-3">
                      <label className="flex items-start gap-2 text-xs font-medium cursor-pointer">
                        <input type="checkbox" {...form.register('agreeConduct')} className="w-4 h-4 mt-0.5 accent-[var(--color-t4c-green)]" />
                        <span>I accept the <span className="font-bold text-[var(--color-t4c-green)]">Code of Conduct</span></span>
                      </label>
                      {form.formState.errors.agreeConduct && <p className={errText}>{form.formState.errors.agreeConduct.message as string}</p>}
                      <label className="flex items-start gap-2 text-xs font-medium cursor-pointer">
                        <input type="checkbox" {...form.register('agreePrivacy')} className="w-4 h-4 mt-0.5 accent-[var(--color-t4c-green)]" />
                        <span>I accept the <a href="/privacy" target="_blank" rel="noreferrer" className="font-bold text-[var(--color-t4c-green)] underline">Privacy Policy</a> (POPIA Act 4 of 2013)</span>
                      </label>
                      {form.formState.errors.agreePrivacy && <p className={errText}>{form.formState.errors.agreePrivacy.message as string}</p>}
                      <label className="flex items-start gap-2 text-xs font-medium cursor-pointer">
                        <input type="checkbox" {...form.register('agreeTerms')} className="w-4 h-4 mt-0.5 accent-[var(--color-t4c-green)]" />
                        <span>I accept the <a href="/terms" target="_blank" rel="noreferrer" className="font-bold text-[var(--color-t4c-green)] underline">Terms of Service</a> (admissions, fees, conduct)</span>
                      </label>
                      {form.formState.errors.agreeTerms && <p className={errText}>{(form.formState.errors.agreeTerms.message as string) || 'Terms must be accepted'}</p>}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className={label}>Highest university degree</label>
                        <Input placeholder="MSc Computer Science" {...form.register('highestDegree')} />
                        {form.formState.errors.highestDegree && <p className={errText}>{form.formState.errors.highestDegree.message as string}</p>}
                      </div>
                      <div className="space-y-2">
                        <label className={label}>Field of study</label>
                        <Input placeholder="Distributed Systems" {...form.register('degreeField')} />
                        {form.formState.errors.degreeField && <p className={errText}>{form.formState.errors.degreeField.message as string}</p>}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className={label}>Teaching certificate / professional license <span className="font-normal text-neutral-500">(optional now - needed before approval)</span></label>
                      <Input placeholder="SACE Registration No. / PGCE" {...form.register('teachingCertificate')} />
                      {form.formState.errors.teachingCertificate && <p className={errText}>{form.formState.errors.teachingCertificate.message as string}</p>}
                    </div>
                    <div className="space-y-2">
                      <label className={label}>Teaching phase</label>
                      <PhaseSummary phaseId={dept} onChange={() => setStep(2)} />
                    </div>
                    <FileUpload
                      label="Degree / certificate scans (optional now)"
                      multiple
                      hint="Upload now or later - verification needs them before approval. On a phone you can take photos or pick from your gallery."
                      {...makeUploadHandler('teacherDegreeDocs')}
                    />
                    {uploads.teacherDegreeDocs.length === 0 && <p className="text-[11px] text-neutral-500">Not uploaded yet - that's fine, add them when you're ready.</p>}
                    <label className="flex items-start gap-2 text-xs font-medium cursor-pointer">
                      <input type="checkbox" {...form.register('backgroundCheckConsent')} className="w-4 h-4 mt-0.5 accent-[var(--color-t4c-green)]" />
                      <span>I consent to a <span className="font-bold text-[var(--color-t4c-green)]">criminal record / police check</span> for child safety clearance <span className="font-normal text-neutral-500">(required before approval - you can consent later when we prompt you)</span></span>
                    </label>
                    {form.formState.errors.backgroundCheckConsent && <p className={errText}>{form.formState.errors.backgroundCheckConsent.message as string}</p>}
                  </div>
                )}
                <div className="flex gap-3 pt-2">
                  <Button variant="outline" onClick={back} className="gap-2"><ArrowLeft size={16} /> Back</Button>
                  <Button onClick={next} className="ml-auto gap-2">Continue <ArrowRight size={16} /></Button>
                </div>
              </div>
            )}

            {/* STEP 6 - Learner: Payment / Teacher: Professional + Payroll */}
            {step === 6 && (
              <div className="space-y-4 xs:space-y-6">
                <div>
                  <h1 className="text-[22px] xs:text-[26px] sm:text-[32px] font-medium tracking-tight leading-tight" style={{ fontFamily: 'Playfair Display, serif' }}>
                    {role === 'teacher' ? 'Professional history & financial setup' : 'Payment details'}
                  </h1>
                  <p className="text-xs xs:text-sm text-neutral-600 mt-2">
                    {role === 'teacher' ? 'Resume and a verified reference now; tax and banking details are only needed at your first payout.' : 'Choose PayFast now, pay later from your dashboard, EFT bank transfer or scholarship.'}
                  </p>
                </div>

                {role === 'learner' ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {[
                        { id: 'tuition', title: 'Tuition', desc: 'Pay by card / PayFast', icon: <CreditCard size={18} /> },
                        { id: 'eft', title: 'EFT transfer', desc: 'Bank details + proof', icon: <Landmark size={18} /> },
                        { id: 'scholarship', title: 'Scholarship', desc: 'Apply / document', icon: <Award size={18} /> },
                      ].map(pm => (
                        <button key={pm.id} type="button" onClick={() => form.setValue('paymentMethod', pm.id)}
                          className={`p-4 rounded-[12px] border text-left flex flex-col gap-2 transition-colors ${form.watch('paymentMethod') === pm.id ? 'border-[var(--color-t4c-green)] ring-1 ring-[var(--color-t4c-green)] bg-white' : 'border-[#E2E8F0] bg-white hover:border-neutral-300'}`}>
                          <span className="text-[var(--color-t4c-green)]">{pm.icon}</span>
                          <span className="text-sm font-semibold">{pm.title}</span>
                          <span className="text-xs text-neutral-500">{pm.desc}</span>
                        </button>
                      ))}
                    </div>
                    <div className="space-y-2">
                      <label className={label}>Payer name (parent / guardian / sponsor / self) <span className="font-normal text-neutral-500">(optional - defaults to the learner)</span></label>
                      <Input placeholder="Mrs. N. Khumalo" {...form.register('payerName')} />
                      {form.formState.errors.payerName && <p className={errText}>{form.formState.errors.payerName.message as string}</p>}
                    </div>
                    {form.watch('paymentMethod') === 'tuition' ? (
                      <Card className="bg-[var(--color-canvas-soft)] border-dashed">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-sm font-medium">PayFast secure checkout</p>
                          <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">ZAR</span>
                        </div>
                        <p className="text-xs text-neutral-600 mt-1">
                          Card, Instant EFT, SnapScan or Mobicred. You'll be redirected to PayFast to pay -
                          T4C never sees your card details. The amount is calculated from your selected phase.
                        </p>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {(['monthly', 'annual'] as const).map(p => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => form.setValue('paymentPlan', p)}
                              className={`px-3 py-2 rounded-[8px] border text-xs font-semibold transition-colors ${form.watch('paymentPlan') === p ? 'bg-[var(--color-t4c-black)] text-white border-[var(--color-t4c-black)]' : 'bg-white border-[#E2E8F0] hover:border-[var(--color-t4c-green)]'}`}
                            >
                              {p === 'monthly' ? 'Monthly tuition' : 'Annual (12 months)'}
                            </button>
                          ))}
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="When to pay">
                          <button
                            type="button"
                            aria-pressed={!!form.watch('payNow')}
                            onClick={() => form.setValue('payNow', true)}
                            className={`px-3 py-2 rounded-[8px] border text-xs font-semibold transition-colors ${form.watch('payNow') ? 'bg-[var(--color-t4c-green)] text-white border-[var(--color-t4c-green)]' : 'bg-white border-[#E2E8F0] hover:border-[var(--color-t4c-green)]'}`}
                          >
                            Pay now with PayFast
                          </button>
                          <button
                            type="button"
                            aria-pressed={!form.watch('payNow')}
                            onClick={() => form.setValue('payNow', false)}
                            className={`px-3 py-2 rounded-[8px] border text-xs font-semibold transition-colors ${!form.watch('payNow') ? 'bg-[var(--color-t4c-black)] text-white border-[var(--color-t4c-black)]' : 'bg-white border-[#E2E8F0] hover:border-[var(--color-t4c-green)]'}`}
                          >
                            Pay later from dashboard
                          </button>
                        </div>
                        <p className="mt-2 text-[11px] text-neutral-500">
                          {form.watch('payNow')
                            ? 'You will be redirected to PayFast after registration to complete payment.'
                            : 'No payment today - your registration is saved and we invoice you. Pay any time from your dashboard.'}
                        </p>
                      </Card>
                    ) : form.watch('paymentMethod') === 'eft' ? (
                      <div className="space-y-3">
                        <p className="text-xs leading-relaxed text-neutral-600">
                          Prefer a direct bank transfer? Pay the fees into the account below and upload your
                          proof of payment. Your application stays <strong>invoice pending</strong> until
                          admissions verifies the deposit — no card details and no PayFast redirect.
                        </p>
                        <EftDetails reference={eftReference(auth.currentUser?.uid || '')} />
                        <FileUpload
                          label="Proof of payment (EFT)"
                          multiple
                          hint="Bank slip or confirmation screenshot — PDF, DOC/DOCX, PNG or JPG (max 10 MB each)."
                          {...makeUploadHandler('eftProof')}
                        />
                        {uploads.eftProof.length === 0 && (
                          <p className="text-[11px] text-neutral-500">No proof uploaded yet - that's fine. Your place confirms once admissions verifies the deposit; email the slip to admissions@triple4c.com if you don't upload it here.</p>
                        )}
                      </div>
                    ) : (
                      <>
                        <FileUpload
                          label="Scholarship documentation (optional now)"
                          multiple
                          hint="Needed to assess a scholarship - upload now, or later when we prompt you."
                          {...makeUploadHandler('scholarshipDoc')}
                        />
                        {uploads.scholarshipDoc.length === 0 && form.watch('paymentMethod') === 'scholarship' && <p className="text-[11px] text-neutral-500">Not uploaded yet - that's fine, we will remind you.</p>}
                      </>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className={label}>Years of experience</label>
                        <Input type="number" min="0" placeholder="8" {...form.register('yearsExperience')} />
                        {form.formState.errors.yearsExperience && <p className={errText}>{form.formState.errors.yearsExperience.message as string}</p>}
                      </div>
                      <div className="space-y-2">
                        <label className={label}>Verified reference contact</label>
                        <Input placeholder="Prof. Dean - dean@university.ac.za" {...form.register('referenceContact')} />
                        {form.formState.errors.referenceContact && <p className={errText}>{form.formState.errors.referenceContact.message as string}</p>}
                      </div>
                    </div>
                    <FileUpload
                      label="Detailed resume (optional now)"
                      hint="Upload now or later - it supports your application review."
                      {...makeUploadHandler('teacherResume')}
                    />
                    {uploads.teacherResume.length === 0 && <p className="text-[11px] text-neutral-500">Not uploaded yet - that's fine, add it later.</p>}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className={`${label} flex items-center gap-1.5`}><Landmark size={13} /> Tax identification number <span className="font-normal text-neutral-500">(optional now - needed at first payout)</span></label>
                        <Input placeholder="1234567890" {...form.register('taxId')} />
                        {form.formState.errors.taxId && <p className={errText}>{form.formState.errors.taxId.message as string}</p>}
                        <p className="text-[11px] text-neutral-400">Stored masked (****+last 3)</p>
                      </div>
                      <div className="space-y-2">
                        <label className={`${label} flex items-center gap-1.5`}><CreditCard size={13} /> Banking details (payroll) <span className="font-normal text-neutral-500">(optional now - needed at first payout)</span></label>
                        <Input placeholder="Bank • Account • Branch code" {...form.register('bankDetails')} />
                        {form.formState.errors.bankDetails && <p className={errText}>{form.formState.errors.bankDetails.message as string}</p>}
                        <p className="text-[11px] text-neutral-400">Flag stored only - raw details go to encrypted payroll, not Firestore</p>
                      </div>
                    </div>
                  </div>
                )}

                {error && <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded px-3 py-2">{error}</p>}
                {/* Honeypot anti-spam field — hidden from humans, bots fill it. */}
                <div aria-hidden="true" className="absolute -left-[9999px] top-auto w-px h-px overflow-hidden">
                  <label>Website (leave blank)
                    <input type="text" tabIndex={-1} autoComplete="off" {...form.register('companyWebsite')} />
                  </label>
                </div>
                <div className="flex gap-3 pt-2">
                  <Button variant="outline" onClick={back} className="gap-2" disabled={submitting}><ArrowLeft size={16} /> Back</Button>
                  <Button onClick={form.handleSubmit(onSubmit)} className="ml-auto gap-2" disabled={submitting}>{submitting ? 'Submitting…' : 'Complete registration'} <CheckCircle2 size={16} /></Button>
                </div>
                <p className="text-[11px] text-neutral-500 text-center">POPIA Act 4 of 2013 compliant. Sensitive fields are masked; documents upload to private Firebase Storage. Data lands in the <span className="font-mono font-bold">{role === 'teacher' ? 'teacher_applications' : 'students'}</span> ledger.</p>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
