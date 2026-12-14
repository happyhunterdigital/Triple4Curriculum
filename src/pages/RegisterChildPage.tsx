import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { deleteApp, getApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  sendEmailVerification,
  setPersistence,
  updateProfile,
} from 'firebase/auth';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { clearDownloadToken, documentUploadMetadata } from '../lib/storage';
import { replaceStudentDocuments } from '../lib/studentDocuments';
import { CheckCircle2, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { FileUpload, type UploadedFileMeta } from '../components/ui/FileUpload';
import { useAuth } from '../lib/authContext';
import { getDb, getStorageClient } from '../lib/firebase';
import { isMinorFromDob, learnerMissingItems } from '../lib/onboardingProgress';

const PHASES = [
  { id: 'Foundation', label: 'Foundation', grades: 'Grade R-3', desc: 'Playful, sensory, movement', icon: '🧸' },
  { id: 'Intermediate', label: 'Intermediate', grades: 'Grade 4-6', desc: 'Core mastery & inquiry', icon: '📚' },
  { id: 'Senior', label: 'Senior', grades: 'Grade 7-9', desc: 'Depth & subject choice', icon: '📖' },
  { id: 'FET', label: 'FET', grades: 'Grade 10-12', desc: 'Cambridge Grade 12 finals', icon: '🎓' },
];

const label = 'text-xs font-medium';
const errText = 'text-xs text-rose-600';

/**
 * Guardian registration: a signed-in parent or teacher registers a child
 * with the child's OWN login (email + password) for live classes. The
 * child's Auth account is created on a secondary Firebase app instance so
 * the guardian's session is never disturbed. The learner record is linked
 * back via parentUid, so the guardian can manage/switch between children
 * from their dashboard.
 */
export const RegisterChildPage: React.FC = () => {
  useEffect(() => { document.title = 'Register a child: Triple 4 Curriculum Online School'; }, []);
  const { currentUser } = useAuth();

  const [childName, setChildName] = useState('');
  const [childEmail, setChildEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState('');
  const [dob, setDob] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [previousSchool, setPreviousSchool] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianContact, setGuardianContact] = useState('');
  const [agreeConduct, setAgreeConduct] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);

  const [transcripts, setTranscripts] = useState<UploadedFileMeta[]>([]);
  const pendingFiles = useRef(new Map<string, File>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ name: string; email: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const derivedMinor = isMinorFromDob(dob);

  // Prefill guardian details + home address from the guardian's own record.
  useEffect(() => {
    if (!currentUser) return;
    setGuardianName((v) => v || currentUser.name || '');
    setGuardianContact((v) => v || currentUser.email || '');
    let cancelled = false;
    (async () => {
      try {
        const db = await getDb();
        const { getDoc } = await import('firebase/firestore');
        const snap = await getDoc(doc(db, 'students', currentUser.id));
        if (!cancelled && snap.exists()) {
          const addr = (snap.data() as Record<string, any>)?.personal?.homeAddress;
          if (typeof addr === 'string' && addr) setHomeAddress((v) => v || addr);
        }
      } catch { /* prefill is best-effort */ }
    })();
    return () => { cancelled = true; };
  }, [currentUser]);

  const stashUpload = async (file: File): Promise<UploadedFileMeta> => {
    const meta = { name: file.name, size: file.size, type: file.type };
    pendingFiles.current.set(`${meta.name}:${meta.size}:${meta.type}`, file);
    return { path: `local/${meta.name}`, ...meta };
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!currentUser) errs.form = 'You need to be signed in as the guardian first.';
    if (childName.trim().length < 2) errs.childName = 'Child full name is required';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(childEmail.trim())) errs.childEmail = 'Enter the child login email';
    else if (currentUser && childEmail.trim().toLowerCase() === (currentUser.email || '').toLowerCase()) {
      errs.childEmail = 'Each child needs their own login email — this is your guardian login email';
    }
    if (password.length < 6) errs.password = 'Min 6 characters';
    if (!phase) errs.phase = 'Choose the phase the child is applying for';
    if (dob && derivedMinor === null) errs.dob = 'Enter a valid date of birth';
    if (homeAddress && homeAddress.length < 5) errs.homeAddress = 'Home address looks too short';
    if (derivedMinor) {
      if (guardianName.trim().length < 2) errs.guardianName = 'Guardian name required for minors';
      if (guardianContact.trim().length < 5) errs.guardianContact = 'Guardian contact required for minors';
    }
    if (!agreeConduct) errs.agreeConduct = 'Code of conduct must be accepted';
    if (!agreePrivacy) errs.agreePrivacy = 'Privacy policy must be accepted';
    if (!agreeTerms) errs.agreeTerms = 'Terms of Service must be accepted';
    setFieldErrors(errs);
    setError(errs.form || null);
    return Object.keys(errs).length === 0;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || busy) return;
    setError(null);
    if (!validate()) return;
    setBusy(true);

    const guardianUid = currentUser.id;
    const email = childEmail.trim().toLowerCase();
    let childUid = '';

    // 1) Create the child's OWN login on a secondary app instance. The
    //    guardian's primary session is untouched (in-memory persistence).
    const secondary = initializeApp(getApp().options, `child-creator-${Date.now()}`);
    try {
      const secAuth = getAuth(secondary);
      await setPersistence(secAuth, inMemoryPersistence);
      const cred = await createUserWithEmailAndPassword(secAuth, email, password);
      childUid = cred.user.uid;
      await updateProfile(cred.user, { displayName: childName.trim() }).catch(() => {});
      void sendEmailVerification(cred.user).catch(() => {});
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const messages: Record<string, string> = {
        'auth/email-already-in-use': 'That email already has an account. Each child needs their own unique login email.',
        'auth/weak-password': 'Choose a password with at least 6 characters.',
        'auth/invalid-email': 'Enter a valid email address for the child login.',
        'auth/network-request-failed': 'Network problem - check your connection and try again.',
        'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
      };
      setError(messages[code] || (err instanceof Error ? err.message : 'The child account could not be created.'));
      return;
    } finally {
      await deleteApp(secondary).catch(() => {});
    }

    try {
      const [db, storage] = await Promise.all([getDb(), getStorageClient()]);

      // 2) Upload any transcripts under the guardian's storage namespace.
      const transcriptDocs: UploadedFileMeta[] = [];
      for (const meta of transcripts) {
        const file = pendingFiles.current.get(`${meta.name}:${meta.size}:${meta.type}`);
        if (!file) continue;
        try {
          const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const path = `registrations/${guardianUid}/${Date.now()}_${safeName}`;
          const storageRef = ref(storage, path);
          await uploadBytes(storageRef, file, documentUploadMetadata(file));
          // Path only: no permanent download URL goes into the ledger.
          await clearDownloadToken(storageRef);
          transcriptDocs.push({ path, name: file.name, size: file.size, type: file.type, downloadURL: '' });
        } catch { /* deferred: flagged in missingItems instead of blocking */ }
      }

      const isMinor = derivedMinor ?? false;
      const gName = guardianName.trim() || currentUser.name || '';
      const gContact = guardianContact.trim() || currentUser.email || '';
      const missingItems = learnerMissingItems({
        dob,
        homeAddress,
        previousSchool,
        paymentMethod: 'tuition',
        uploadCounts: { learnerTranscripts: transcriptDocs.length },
      });

      // 3) Child learner record + login profile, written atomically. The
      //    guardian's session owns the writes via the parentUid rules.
      const batch = writeBatch(db);
      batch.set(doc(db, 'students', childUid), {
        uid: childUid,
        parentUid: guardianUid,
        role: 'learner',
        department: phase,
        name: childName.trim(),
        email,
        photoURL: '',
        avatarUrl: '',
        provider: 'email',
        createdAt: serverTimestamp(),
        personal: {
          dob: dob || '',
          homeAddress: homeAddress.trim(),
          isMinor,
          guardian: { name: gName, contact: gContact, consentGiven: true },
        },
        academic: {
          previousSchool: previousSchool.trim(),
          lastGrade: phase,
          transcriptsProvided: transcriptDocs.length > 0,
          documents: [],
        },
        legal: {
          codeOfConductAccepted: true,
          privacyPolicyAccepted: true,
          termsAccepted: true,
          popiaCompliant: true,
        },
        payment: {
          method: 'tuition',
          payerName: gName,
          status: 'invoice_pending',
          plan: 'monthly',
          documents: [],
        },
        enrollmentStatus: 'active',
        level: 'NQF-8',
        missingItems,
        profileComplete: missingItems.length === 0,
      });
      batch.set(doc(db, 'users', childUid), {
        uid: childUid,
        parentUid: guardianUid,
        name: childName.trim(),
        email,
        role: 'learner',
        avatarUrl: '',
        photoURL: '',
        departmentId: phase,
        provider: 'email',
        privacyPolicyAccepted: true,
        codeOfConductAccepted: true,
        termsAccepted: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      // Document metadata goes to the restricted subcollection, not the
      // staff-readable learner record.
      if (transcriptDocs.length > 0) {
        await replaceStudentDocuments(childUid, 'academic', transcriptDocs, { parentUid: guardianUid });
      }

      setDone({ name: childName.trim(), email });
    } catch {
      setError(`The child login (${email}) was created but the profile could not be saved. Please contact support@triple4c.com — do not register again with the same email.`);
    } finally {
      setBusy(false);
    }
  };

  const resetForm = () => {
    setChildName(''); setChildEmail(''); setPassword(''); setPhase('');
    setDob(''); setPreviousSchool(''); setTranscripts([]);
    pendingFiles.current.clear();
    setAgreeConduct(false); setAgreePrivacy(false); setAgreeTerms(false);
    setFieldErrors({}); setError(null); setDone(null);
  };

  if (done) {
    return (
      <div className="w-full max-w-[680px] mx-auto px-3 py-10 text-center space-y-5">
        <div className="mx-auto w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
          <CheckCircle2 size={32} className="text-[var(--color-t4c-green)]" />
        </div>
        <div>
          <h1 className="text-[26px] font-medium tracking-tight" style={{ fontFamily: 'Playfair Display, serif' }}>
            {done.name} is registered
          </h1>
          <p className="text-sm text-neutral-600 mt-2 max-w-md mx-auto">
            Their own login is <strong>{done.email}</strong> — they sign in with it at the login page for
            live classes. Tuition is invoice pending and can be paid from their dashboard once they sign in.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button onClick={resetForm}>Register another child</Button>
          <Link
            to="/dashboard"
            className="inline-flex min-h-11 items-center rounded-full border border-[#E2E8F0] bg-white px-5 text-[11px] font-bold uppercase tracking-widest hover:border-[var(--color-t4c-green)]"
          >
            Back to my dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[680px] mx-auto px-3 xs:px-4 py-6 sm:py-10 space-y-6">
      <div>
        <h1 className="text-[24px] xs:text-[28px] font-medium tracking-tight leading-tight" style={{ fontFamily: 'Playfair Display, serif' }}>
          Register a child
        </h1>
        <p className="text-xs xs:text-sm text-neutral-600 mt-2">
          Each child gets their <strong>own login</strong> for live classes. You stay signed in as the
          guardian while creating it — then switch between children any time from your dashboard.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-5">
        <div className="space-y-4">
          <div className="space-y-2">
            <label className={label} htmlFor="rc-name">Child full name</label>
            <Input id="rc-name" placeholder="Sarah Khumalo" value={childName} onChange={(e) => setChildName(e.target.value)} />
            {fieldErrors.childName && <p className={errText}>{fieldErrors.childName}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className={label} htmlFor="rc-email">Child login email</label>
              <Input id="rc-email" type="email" autoComplete="off" placeholder="child@example.com" value={childEmail} onChange={(e) => setChildEmail(e.target.value)} />
              <p className="text-[11px] text-neutral-500">Must be unique per child — their own address, or an inbox you manage for them.</p>
              {fieldErrors.childEmail && <p className={errText}>{fieldErrors.childEmail}</p>}
            </div>
            <div className="space-y-2">
              <label className={label} htmlFor="rc-password">Child login password</label>
              <div className="relative">
                <Input
                  id="rc-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  className="pr-10"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-500 hover:text-[var(--color-t4c-green)]"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <p className="text-[11px] text-neutral-500">Share it with your child securely, or remember it to switch accounts for them.</p>
              {fieldErrors.password && <p className={errText}>{fieldErrors.password}</p>}
            </div>
          </div>

          <div className="space-y-2">
            <span className={label}>Phase the child is applying for</span>
            <div className="space-y-2">
              {PHASES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={phase === p.id}
                  onClick={() => setPhase(p.id)}
                  className={`w-full text-left px-4 py-3.5 rounded-[12px] border flex items-center gap-3 transition-colors ${phase === p.id ? 'bg-[var(--color-t4c-black)] text-white border-[var(--color-t4c-black)]' : 'bg-white border-[#E2E8F0] hover:border-[var(--color-t4c-green)]'}`}
                >
                  <span className="text-xl shrink-0">{p.icon}</span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-semibold">{p.label}</span>
                      <span className={`text-[11px] font-mono uppercase tracking-wider ${phase === p.id ? 'text-white/60' : 'text-neutral-500'}`}>{p.grades}</span>
                    </span>
                    <span className={`block text-xs mt-0.5 ${phase === p.id ? 'text-white/70' : 'text-neutral-600'}`}>{p.desc}</span>
                  </span>
                  {phase === p.id && <CheckCircle2 size={16} className="text-[var(--color-t4c-yellow)] shrink-0 ml-auto" />}
                </button>
              ))}
            </div>
            {fieldErrors.phase && <p className={errText}>{fieldErrors.phase}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className={label} htmlFor="rc-dob">Date of birth <span className="font-normal text-neutral-500">(can be added later)</span></label>
              <Input id="rc-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
              {fieldErrors.dob && <p className={errText}>{fieldErrors.dob}</p>}
            </div>
            <div className="space-y-2">
              <label className={label} htmlFor="rc-address">Home address <span className="font-normal text-neutral-500">(can be added later)</span></label>
              <Input id="rc-address" placeholder="12 Main Road, Cape Town, 8001" value={homeAddress} onChange={(e) => setHomeAddress(e.target.value)} />
              {fieldErrors.homeAddress && <p className={errText}>{fieldErrors.homeAddress}</p>}
            </div>
          </div>

          {derivedMinor && (
            <p className="text-[11px] text-neutral-600 bg-[var(--color-canvas-soft)] border border-[#E2E8F0] rounded-[8px] px-3 py-2">
              This date of birth shows the child is under 18, so guardian consent details are required below.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className={label} htmlFor="rc-gname">Guardian name</label>
              <Input id="rc-gname" placeholder="Mrs. N. Khumalo" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} />
              {fieldErrors.guardianName && <p className={errText}>{fieldErrors.guardianName}</p>}
            </div>
            <div className="space-y-2">
              <label className={label} htmlFor="rc-gcontact">Guardian contact</label>
              <Input id="rc-gcontact" placeholder="+27 82 000 0000" value={guardianContact} onChange={(e) => setGuardianContact(e.target.value)} />
              {fieldErrors.guardianContact && <p className={errText}>{fieldErrors.guardianContact}</p>}
            </div>
          </div>

          <div className="space-y-2">
            <label className={label} htmlFor="rc-school">Previous school <span className="font-normal text-neutral-500">(optional)</span></label>
            <Input id="rc-school" placeholder="Western Cape High" value={previousSchool} onChange={(e) => setPreviousSchool(e.target.value)} />
          </div>

          <FileUpload
            label="Report cards / transcripts / placement results (optional now)"
            multiple
            hint="Upload now or later from the child's dashboard - on a phone you can take photos of paper reports."
            uploaded={transcripts}
            uploadFile={stashUpload}
            onUploaded={setTranscripts}
          />

          <div className="space-y-3">
            <label className="flex items-start gap-2 text-xs font-medium cursor-pointer">
              <input type="checkbox" checked={agreeConduct} onChange={(e) => setAgreeConduct(e.target.checked)} className="w-4 h-4 mt-0.5 accent-[var(--color-t4c-green)]" />
              <span>I accept the <span className="font-bold text-[var(--color-t4c-green)]">Code of Conduct</span> on behalf of this child</span>
            </label>
            {fieldErrors.agreeConduct && <p className={errText}>{fieldErrors.agreeConduct}</p>}
            <label className="flex items-start gap-2 text-xs font-medium cursor-pointer">
              <input type="checkbox" checked={agreePrivacy} onChange={(e) => setAgreePrivacy(e.target.checked)} className="w-4 h-4 mt-0.5 accent-[var(--color-t4c-green)]" />
              <span>I accept the <a href="/privacy" target="_blank" rel="noreferrer" className="font-bold text-[var(--color-t4c-green)] underline">Privacy Policy</a> (POPIA Act 4 of 2013)</span>
            </label>
            {fieldErrors.agreePrivacy && <p className={errText}>{fieldErrors.agreePrivacy}</p>}
            <label className="flex items-start gap-2 text-xs font-medium cursor-pointer">
              <input type="checkbox" checked={agreeTerms} onChange={(e) => setAgreeTerms(e.target.checked)} className="w-4 h-4 mt-0.5 accent-[var(--color-t4c-green)]" />
              <span>I accept the <a href="/terms" target="_blank" rel="noreferrer" className="font-bold text-[var(--color-t4c-green)] underline">Terms of Service</a> (admissions, fees, conduct)</span>
            </label>
            {fieldErrors.agreeTerms && <p className={errText}>{fieldErrors.agreeTerms}</p>}
          </div>

          <p className="text-[11px] text-neutral-500 flex items-center gap-1.5">
            <ShieldCheck size={13} className="shrink-0 text-[var(--color-t4c-green)]" />
            No payment is taken now — tuition is invoiced per child and can be paid from the child's own dashboard after they sign in.
          </p>
        </div>

        {error && <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded px-3 py-2">{error}</p>}

        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            to="/dashboard"
            className="inline-flex min-h-11 items-center rounded-full border border-[#E2E8F0] bg-white px-5 text-[11px] font-bold uppercase tracking-widest hover:border-[var(--color-t4c-green)]"
          >
            Back to dashboard
          </Link>
          <Button type="submit" disabled={busy} className="ml-auto gap-2">
            {busy ? <Loader2 size={16} className="animate-spin" /> : null}
            {busy ? 'Creating child account…' : 'Create child account'}
          </Button>
        </div>
      </form>
    </div>
  );
};
