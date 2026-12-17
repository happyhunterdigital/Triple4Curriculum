import React, { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion, AnimatePresence } from 'framer-motion';
import {
  GraduationCap, Users, CheckCircle2, ArrowRight, ArrowLeft, ShieldCheck,
  CreditCard, Award, Landmark, User, Eye, EyeOff, Check,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { auth, getDb, getStorageClient } from '../../lib/firebase';
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, sendEmailVerification,
  GoogleAuthProvider, signInWithPopup, type User as FbUser
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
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

/** On-device draft for Save & Resume. Sensitive fields are stripped before
 *  saving (see sanitizeDraftValues) and the draft expires after 30 days. */
const DRAFT_KEY = 't4c-onboarding-draft-v2';
const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface OnboardingDraft {
  values: Record<string, unknown>;
  questionId: string;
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

const registrationSchema = z.object({
  role: z.enum(['learner', 'teacher']).optional(),
  department: z.string().optional(),
  name: z.string().optional(),
  email: z.string().optional(),
  password: z.string().optional(),
  // Learner - Personal. Guardian requirement is derived from DOB (isMinorFromDob),
  // never self-declared - a minor cannot forget to tick the box.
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
  // Spam honeypot - must stay empty (bots fill it).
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
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

type QuestionKind =
  | 'choice' | 'text' | 'email' | 'password' | 'date' | 'tel' | 'number'
  | 'consent' | 'agreements' | 'avatar' | 'review';

interface ChoiceOption {
  value: string;
  label: string;
  desc?: string;
  icon?: React.ReactNode;
}

interface Question {
  id: string;
  kind: QuestionKind;
  prompt: string;
  helper?: string;
  field?: keyof FormValues;
  placeholder?: string;
  optional?: boolean;
  options?: ChoiceOption[];
  withGoogle?: boolean;
  onPick?: (value: string) => void;
  render?: () => React.ReactNode;
}

export const OnboardingFlow: React.FC = () => {
  useEffect(() => { document.title = 'Apply / Sign in: Triple 4 Curriculum Online School'; }, []);
  const [initialDraft] = useState<OnboardingDraft | null>(loadDraft);
  const [stepIndex, setStepIndex] = useState(0);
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
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (advanceTimer.current) clearTimeout(advanceTimer.current); }, []);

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
  const paymentMethod = form.watch('paymentMethod');
  const derivedMinor = isMinorFromDob(dob);

  // ── Conversational question list (one question per screen) ────────────────
  const questions: Question[] = [];
  questions.push({
    id: 'role', kind: 'choice', field: 'role',
    prompt: 'How are you joining the academy today?',
    helper: 'One tap to start - full registration differs by role.',
    options: [
      { value: 'learner', label: 'Learner', desc: 'Join live classes, Grade R-12', icon: <GraduationCap size={26} /> },
      { value: 'teacher', label: 'Teacher', desc: 'Apply to teach at T4C', icon: <Users size={26} /> },
    ],
  });
  if (role) {
    questions.push({
      id: 'department', kind: 'choice', field: 'department',
      prompt: role === 'teacher' ? 'Which phase will you teach?' : 'Which phase are you applying for?',
      helper: 'Choose the grade band - you can change it later.',
      options: PHASES.map(p => ({ value: p.id, label: `${p.icon} ${p.label}`, desc: `${p.grades} · ${p.desc}` })),
      onPick: (value) => { form.setValue('lastGrade', value); form.setValue('teachingPhase', value); },
    });
    questions.push({
      id: 'name', kind: 'text', field: 'name',
      prompt: "What's your full name?",
      placeholder: 'Sarah Student',
    });
    if (role === 'learner') {
      questions.push({
        id: 'dob', kind: 'date', field: 'dob', optional: true,
        prompt: 'When were you born?',
        helper: 'Places you in the right phase and triggers guardian consent for minors - you can add it later.',
      });
      if (derivedMinor) {
        questions.push({
          id: 'guardianName', kind: 'text', field: 'guardianName',
          prompt: 'Who is your parent or legal guardian?',
          placeholder: 'Mrs. N. Khumalo',
        });
        questions.push({
          id: 'guardianContact', kind: 'tel', field: 'guardianContact',
          prompt: 'How can we reach your guardian?',
          placeholder: '+27 82 000 0000',
        });
      }
      questions.push({
        id: 'homeAddress', kind: 'text', field: 'homeAddress', optional: true,
        prompt: 'Where do you live?',
        helper: 'Used for placement records - can be added later.',
        placeholder: '12 Main Road, Cape Town, 8001',
      });
      questions.push({
        id: 'previousSchool', kind: 'text', field: 'previousSchool', optional: true,
        prompt: 'Which school did you attend before?',
        helper: "No previous school? Skip - it's optional.",
        placeholder: 'Western Cape High',
      });
    } else {
      questions.push({ id: 'highestDegree', kind: 'text', field: 'highestDegree', prompt: 'What is your highest degree?', placeholder: 'MSc Computer Science' });
      questions.push({ id: 'degreeField', kind: 'text', field: 'degreeField', prompt: 'What did you study?', placeholder: 'Distributed Systems' });
      questions.push({
        id: 'teachingCertificate', kind: 'text', field: 'teachingCertificate', optional: true,
        prompt: 'Do you have a teaching certificate or licence?',
        helper: 'SACE registration / PGCE - can be added before approval.',
        placeholder: 'SACE Registration No. / PGCE',
      });
      questions.push({ id: 'yearsExperience', kind: 'number', field: 'yearsExperience', prompt: 'How many years have you taught?', placeholder: '8' });
      questions.push({
        id: 'referenceContact', kind: 'text', field: 'referenceContact',
        prompt: 'Who can verify your experience?',
        helper: 'A reference we may contact.',
        placeholder: 'Prof. Dean - dean@university.ac.za',
      });
      questions.push({
        id: 'idType', kind: 'choice', field: 'idType',
        prompt: 'Which ID do you have?',
        options: [
          { value: 'national_id', label: 'National ID' },
          { value: 'passport', label: 'Passport' },
          { value: 'drivers_license', label: "Driver's licence" },
        ],
      });
      questions.push({
        id: 'idNumber', kind: 'text', field: 'idNumber',
        prompt: "What's your ID number?",
        helper: 'Stored masked (**** + last 3) under POPIA.',
        placeholder: '8801235111088',
      });
      questions.push({
        id: 'addressVerified', kind: 'consent', field: 'addressVerified',
        prompt: 'Do you have proof of address?',
        helper: 'A utility bill or lease under 3 months old - you can also upload it later from your dashboard.',
      });
      questions.push({
        id: 'backgroundCheckConsent', kind: 'consent', field: 'backgroundCheckConsent',
        prompt: 'May we run a background check?',
        helper: 'Required before approval for child safety - you can consent later when we prompt you.',
      });
      questions.push({
        id: 'taxId', kind: 'text', field: 'taxId', optional: true,
        prompt: 'Tax identification number',
        helper: 'Only needed at your first payout - skip for now if you like.',
        placeholder: '1234567890',
      });
      questions.push({
        id: 'bankDetails', kind: 'text', field: 'bankDetails', optional: true,
        prompt: 'Banking details for payroll',
        helper: 'Only needed at your first payout. We store a flag, raw details go to encrypted payroll.',
        placeholder: 'Bank · Account · Branch code',
      });
    }

    // Contact details last: by now the visitor is invested.
    questions.push({
      id: 'email', kind: 'email', field: 'email', withGoogle: true,
      prompt: 'Where should we email you?',
      helper: 'Your login and admissions updates - or continue with Google.',
      placeholder: 'sarah@example.com',
    });
    if (!googleUser) {
      questions.push({
        id: 'password', kind: 'password', field: 'password',
        prompt: 'Choose a password',
        helper: 'At least 6 characters. You can reset it later from the login page.',
        placeholder: '••••••••',
      });
    }

    questions.push({
      id: 'avatar', kind: 'avatar', optional: true,
      prompt: 'Add a profile photo',
      helper: 'Optional - face clearly visible, plain background. JPG, PNG or WebP, max 5 MB.',
    });

    if (role === 'learner') {
      questions.push({ id: 'agreements', kind: 'agreements', prompt: 'Before we continue' });
      questions.push({
        id: 'paymentMethod', kind: 'choice', field: 'paymentMethod',
        prompt: 'How would you like to pay?',
        helper: 'Nothing is charged during this form - documents and payment are handled from your dashboard.',
        options: [
          { value: 'tuition', label: 'Tuition', desc: 'Pay by card / PayFast', icon: <CreditCard size={18} /> },
          { value: 'eft', label: 'EFT transfer', desc: 'Bank details + proof later', icon: <Landmark size={18} /> },
          { value: 'scholarship', label: 'Scholarship', desc: 'Apply / document later', icon: <Award size={18} /> },
        ],
      });
      if (paymentMethod === 'tuition') {
        questions.push({
          id: 'paymentPlan', kind: 'choice', field: 'paymentPlan',
          prompt: 'Monthly or annual?',
          options: [
            { value: 'monthly', label: 'Monthly tuition', desc: 'Pay month by month' },
            { value: 'annual', label: 'Annual (12 months)', desc: 'One payment for the year' },
          ],
        });
        questions.push({
          id: 'payNow', kind: 'choice', field: 'payNow',
          prompt: 'When would you like to pay?',
          options: [
            { value: 'now', label: 'Pay now with PayFast', desc: 'Card, Instant EFT, SnapScan - after registration' },
            { value: 'later', label: 'Pay later from dashboard', desc: 'We invoice you - no payment today' },
          ],
        });
      }
      questions.push({
        id: 'payerName', kind: 'text', field: 'payerName', optional: true,
        prompt: 'Who is paying?',
        helper: 'Parent, guardian, sponsor or yourself - defaults to the learner.',
        placeholder: 'Mrs. N. Khumalo',
      });
    }

    questions.push({ id: 'review', kind: 'review', prompt: 'Everything look right?' });
  }

  const current = questions[Math.min(stepIndex, questions.length - 1)];

  // Keep the index valid when answers add/remove conditional questions.
  useEffect(() => {
    if (stepIndex > questions.length - 1) setStepIndex(Math.max(0, questions.length - 1));
  }, [questions.length, stepIndex]);

  // Resume the saved question once, on mount (values are already restored).
  useEffect(() => {
    const id = initialDraft?.questionId;
    if (!id) return;
    const idx = questions.findIndex(q => q.id === id);
    if (idx > 0) setStepIndex(idx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
            questionId: current?.id ?? 'role',
            savedAt: Date.now(),
          };
          localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
          setDraftSavedAt(draft.savedAt);
        } catch { /* storage unavailable (private mode) - flow still works */ }
      }, 400);
    });
    return () => { sub.unsubscribe(); if (timer) clearTimeout(timer); };
  }, [form, stepIndex, completed, current?.id]);

  const setErr = (field: keyof FormValues, msg: string) => form.setError(field, { message: msg } as never);

  const advance = () => setStepIndex(i => Math.min(questions.length - 1, i + 1));
  const back = () => setStepIndex(i => Math.max(0, i - 1));

  /** Per-question validation. Mirrors the previous step gates. */
  const validateCurrent = (): boolean => {
    if (!current) return true;
    const v = form.getValues();
    switch (current.id) {
      case 'role':
        if (!v.role) { setError('Pick Learner or Teacher to continue.'); return false; }
        return true;
      case 'department':
        if (!v.department) { setError('Choose a phase to continue.'); return false; }
        return true;
      case 'name':
        if (!v.name || v.name.trim().length < 2) { setErr('name', 'Please enter your full name'); return false; }
        return true;
      case 'dob':
        if (v.dob && isMinorFromDob(v.dob) === null) { setErr('dob', 'Enter a valid date of birth'); return false; }
        return true;
      case 'homeAddress':
        if (v.homeAddress && v.homeAddress.trim().length < 5) { setErr('homeAddress', 'Home address looks too short'); return false; }
        return true;
      case 'guardianName':
        if (!v.guardianName || v.guardianName.trim().length < 2) { setErr('guardianName', 'Guardian name is required for minors'); return false; }
        return true;
      case 'guardianContact':
        if (!v.guardianContact || v.guardianContact.trim().length < 5) { setErr('guardianContact', 'Guardian contact is required for minors'); return false; }
        return true;
      case 'email':
        if (!googleUser) {
          if (!v.email || !EMAIL_RE.test(v.email)) { setErr('email', 'Enter a valid email address'); return false; }
        }
        return true;
      case 'password':
        if (!googleUser) {
          if (!v.password || v.password.length < 6) { setErr('password', 'Use at least 6 characters'); return false; }
        }
        return true;
      case 'agreements': {
        let ok = true;
        if (!v.agreeConduct) { setErr('agreeConduct', 'Code of conduct must be accepted'); ok = false; }
        if (!v.agreePrivacy) { setErr('agreePrivacy', 'Privacy policy must be accepted'); ok = false; }
        if (!v.agreeTerms) { setErr('agreeTerms', 'Terms of Service must be accepted'); ok = false; }
        return ok;
      }
      case 'highestDegree':
        if (!v.highestDegree || v.highestDegree.trim().length < 2) { setErr('highestDegree', 'Highest degree is required'); return false; }
        return true;
      case 'degreeField':
        if (!v.degreeField || v.degreeField.trim().length < 2) { setErr('degreeField', 'Field of study is required'); return false; }
        return true;
      case 'yearsExperience':
        if (!v.yearsExperience) { setErr('yearsExperience', 'Years of experience is required'); return false; }
        return true;
      case 'referenceContact':
        if (!v.referenceContact || v.referenceContact.trim().length < 5) { setErr('referenceContact', 'A verified reference contact is required'); return false; }
        return true;
      case 'idNumber':
        if (v.idNumber && v.idNumber.trim().length < 4) { setErr('idNumber', 'ID number looks too short'); return false; }
        return true;
      default:
        return true;
    }
  };

  const next = (skip = false) => {
    setError(null);
    if (skip || validateCurrent()) advance();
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
    if (!form.getValues('role')) { setError('Select a role first'); return; }
    if (!form.getValues('department')) { setError('Select a phase first'); setStepIndex(1); return; }
    setError(null);
    setSubmitting(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      setGoogleUser(cred.user);
      if (!form.getValues('name')) form.setValue('name', cred.user.displayName || cred.user.email?.split('@')[0] || '');
      if (!form.getValues('email')) form.setValue('email', cred.user.email || '');
      // Continue right after the email question: the password question
      // disappears for Google accounts, so this lands on the next real step.
      const emailIdx = questions.findIndex(q => q.id === 'email');
      setStepIndex(Math.min(questions.length - 1, emailIdx + 1));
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
    // Honeypot: bots fill hidden fields - reject silently as spam.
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

      // Returning applicant? Their record already exists - never overwrite it
      // with a fresh application. The dashboard completion prompts handle any
      // missing items (including documents) for learners and teachers alike.
      const profileCollection = data.role === 'learner' ? 'students' : 'teacher_applications';
      const existingProfile = await getDoc(doc(db, profileCollection, fbUser.uid));
      if (existingProfile.exists()) {
        clearDraft();
        window.location.assign('/dashboard');
        return;
      }

      // Optional profile photo - uploaded after the account exists so the path
      // is scoped to the uid (storage.rules: avatars/{uid}/...).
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

      const base = {
        uid: fbUser.uid, role: data.role, department: data.department,
        name: data.name || fbUser.displayName || fbUser.email, email: data.email || fbUser.email,
        photoURL: avatarUrl || '', avatarUrl: avatarUrl || '',
        provider, createdAt: serverTimestamp(),
      };

      // Guardian status is derived from DOB - never from a self-declared tick.
      const learnerIsMinor = isMinorFromDob(data.dob) ?? false;
      // Documents are intentionally deferred: they are uploaded from the
      // dashboard after registration (never inside this form).
      const uploadCounts: Record<string, number> = {};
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
            transcriptsProvided: false,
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
            // Payer defaults to guardian/learner when skipped - invoicing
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
          documentCounts: { academic: 0, scholarship: 0, eft: 0 },
        });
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
            idDocuments: [],
            addressDocuments: [],
          },
          qualifications: {
            highestDegree: data.highestDegree || '', degreeField: data.degreeField || '',
            teachingCertificate: data.teachingCertificate || '',
            teachingPhase: data.teachingPhase || '',
            documents: [],
          },
          backgroundCheck: { consented: !!data.backgroundCheckConsent, status: 'clearance_pending' },
          professional: {
            yearsExperience: data.yearsExperience || '',
            referenceContact: data.referenceContact || '',
            resumeProvided: false,
            documents: [],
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
  const total = questions.length;
  const progress = total > 0 ? Math.round(((stepIndex + 1) / total) * 100) : 0;

  const renderChoice = (q: Question) => (
    <div className="space-y-2.5">
      {(q.options || []).map(opt => {
        const raw = q.field ? form.watch(q.field) : undefined;
        const selected = q.id === 'payNow'
          ? Boolean(raw) === (opt.value === 'now')
          : String(raw ?? '') === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              if (!q.field) return;
              if (q.id === 'payNow') form.setValue(q.field, (opt.value === 'now') as never);
              else form.setValue(q.field, opt.value as never, { shouldValidate: true });
              q.onPick?.(opt.value);
              // Instant feedback, then advance - the conversational rhythm.
              advanceTimer.current = setTimeout(() => advance(), 190);
            }}
            className={`w-full text-left px-5 py-4 min-h-[56px] rounded-[14px] border flex items-center gap-3 transition-all ${
              selected
                ? 'bg-[var(--color-t4c-black)] text-white border-[var(--color-t4c-black)] shadow-md'
                : 'bg-white border-[#E2E8F0] hover:border-[var(--color-t4c-green)] hover:shadow-sm'
            }`}
          >
            {opt.icon && <span className="shrink-0">{opt.icon}</span>}
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{opt.label}</span>
              {opt.desc && <span className={`block text-xs mt-0.5 ${selected ? 'text-white/70' : 'text-neutral-600'}`}>{opt.desc}</span>}
            </span>
            {selected && <Check size={18} className="ml-auto shrink-0 text-[var(--color-t4c-yellow)]" />}
          </button>
        );
      })}
    </div>
  );

  const renderText = (q: Question) => {
    const field = q.field!;
    if (q.kind === 'password') {
      return (
        <div className="relative">
          <Input
            type={showPassword ? 'text' : 'password'}
            placeholder={q.placeholder}
            className="pr-10 h-12 text-base"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } }}
            {...form.register(field)}
          />
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-500 hover:text-[var(--color-t4c-green)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-t4c-green)]"
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      );
    }
    return (
      <Input
        type={q.kind === 'date' ? 'date' : q.kind === 'number' ? 'number' : q.kind === 'tel' ? 'tel' : q.kind === 'email' ? 'email' : 'text'}
        inputMode={q.kind === 'email' ? 'email' : q.kind === 'tel' ? 'tel' : undefined}
        placeholder={q.placeholder}
        className="h-12 text-base"
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } }}
        {...form.register(field)}
      />
    );
  };

  const renderConsent = (q: Question) => (
    <label className="flex items-start gap-3 p-4 rounded-[14px] border border-[#E2E8F0] bg-white cursor-pointer text-sm">
      <input type="checkbox" className="w-5 h-5 mt-0.5 accent-[var(--color-t4c-green)]" {...form.register(q.field!)} />
      <span className="leading-relaxed">
        Yes, I confirm
        {q.id === 'backgroundCheckConsent' && ' and consent to a criminal record / police check for child safety clearance'}
        {q.id === 'addressVerified' && ' my proof of address is provided'}
      </span>
    </label>
  );

  const renderAgreements = () => (
    <div className="space-y-3">
      <label className="flex items-start gap-3 p-4 rounded-[14px] border border-[#E2E8F0] bg-white cursor-pointer text-sm">
        <input type="checkbox" className="w-5 h-5 mt-0.5 accent-[var(--color-t4c-green)]" {...form.register('agreeConduct')} />
        <span>I accept the <span className="font-bold text-[var(--color-t4c-green)]">Code of Conduct</span></span>
      </label>
      {form.formState.errors.agreeConduct && <p className={errText}>{form.formState.errors.agreeConduct.message as string}</p>}
      <label className="flex items-start gap-3 p-4 rounded-[14px] border border-[#E2E8F0] bg-white cursor-pointer text-sm">
        <input type="checkbox" className="w-5 h-5 mt-0.5 accent-[var(--color-t4c-green)]" {...form.register('agreePrivacy')} />
        <span>I accept the <a href="/privacy" target="_blank" rel="noreferrer" className="font-bold text-[var(--color-t4c-green)] underline">Privacy Policy</a> (POPIA Act 4 of 2013)</span>
      </label>
      {form.formState.errors.agreePrivacy && <p className={errText}>{form.formState.errors.agreePrivacy.message as string}</p>}
      <label className="flex items-start gap-3 p-4 rounded-[14px] border border-[#E2E8F0] bg-white cursor-pointer text-sm">
        <input type="checkbox" className="w-5 h-5 mt-0.5 accent-[var(--color-t4c-green)]" {...form.register('agreeTerms')} />
        <span>I accept the <a href="/terms" target="_blank" rel="noreferrer" className="font-bold text-[var(--color-t4c-green)] underline">Terms of Service</a> (admissions, fees, conduct)</span>
      </label>
      {form.formState.errors.agreeTerms && <p className={errText}>{(form.formState.errors.agreeTerms.message as string) || 'Terms must be accepted'}</p>}
    </div>
  );

  const renderAvatar = () => (
    <div className="flex items-center gap-4">
      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full border border-[#E2E8F0] bg-[var(--color-canvas-soft)] flex items-center justify-center">
        {avatarPreview ? <img src={avatarPreview} alt="Profile photo preview" className="h-full w-full object-cover" /> : <User size={26} className="text-neutral-400" />}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-[11px] font-bold uppercase tracking-wider hover:border-[var(--color-t4c-green)]">
            {avatarPreview ? 'Change photo' : 'Upload photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onAvatarChange} />
          </label>
          {avatarPreview && (
            <button type="button" onClick={clearAvatar} className="text-[11px] font-bold uppercase tracking-wider text-rose-600 underline underline-offset-2">Remove</button>
          )}
        </div>
        {avatarError && <p className="mt-1 text-[11px] text-rose-600">{avatarError}</p>}
      </div>
    </div>
  );

  const renderReview = () => {
    const v = form.getValues();
    const rows: [string, string][] = [
      ['Joining as', v.role === 'teacher' ? 'Teacher' : 'Learner'],
      ['Phase', v.department ? `${v.department} (${PHASES.find(p => p.id === v.department)?.grades ?? ''})` : '—'],
      ['Name', v.name || '—'],
      ...(v.role === 'learner' ? [
        ['Date of birth', v.dob || 'later'],
        ['Guardian', derivedMinor ? `${v.guardianName || '—'} · ${v.guardianContact || '—'}` : 'not required'],
        ['Home address', v.homeAddress || 'later'],
        ['Previous school', v.previousSchool || 'later'],
        ['Payment', `${v.paymentMethod || 'tuition'}${v.paymentMethod === 'tuition' ? ` · ${v.paymentPlan || 'monthly'} · ${v.payNow ? 'pay now' : 'pay later'}` : ''}`],
        ['Payer', v.payerName || 'learner / guardian'],
      ] as [string, string][] : [
        ['Highest degree', v.highestDegree || '—'],
        ['Field', v.degreeField || '—'],
        ['Experience', v.yearsExperience ? `${v.yearsExperience} years` : '—'],
        ['Reference', v.referenceContact || '—'],
        ['ID number', mask(v.idNumber)],
        ['Tax ID', mask(v.taxId)],
        ['Banking', v.bankDetails ? 'provided (flag only)' : 'later'],
      ] as [string, string][]),
      ['Email', googleUser?.email || v.email || '—'],
    ];
    return (
      <div className="space-y-4">
        <div className="rounded-[14px] border border-[#E2E8F0] bg-white divide-y divide-neutral-100">
          {rows.map(([k, val]) => (
            <div key={k} className="flex items-start justify-between gap-4 px-4 py-2.5 text-xs">
              <span className="text-neutral-500 shrink-0">{k}</span>
              <span className="font-semibold text-right text-[var(--color-t4c-black)] break-words">{val}</span>
            </div>
          ))}
        </div>
        <p className="text-[11px] leading-relaxed text-neutral-500">
          <ShieldCheck size={13} className="inline -mt-0.5 mr-1 text-[var(--color-t4c-green)]" />
          After you create your account, documents (ID, birth certificate, school reports, qualifications, CV) are uploaded from your dashboard - never inside this form. Sensitive fields are masked; data lands in the {role === 'teacher' ? 'teacher_applications' : 'students'} ledger.
        </p>
        {error && <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded px-3 py-2">{error}</p>}
        {/* Honeypot anti-spam field - hidden from humans, bots fill it. */}
        <div aria-hidden="true" className="absolute -left-[9999px] top-auto w-px h-px overflow-hidden">
          <label>Website (leave blank)
            <input type="text" tabIndex={-1} autoComplete="off" {...form.register('companyWebsite')} />
          </label>
        </div>
        <div className="flex flex-wrap gap-3 pt-1">
          <Button variant="outline" onClick={back} className="gap-2" disabled={submitting}><ArrowLeft size={16} /> Back</Button>
          <Button onClick={form.handleSubmit(onSubmit)} className="ml-auto gap-2 min-h-11 px-6" disabled={submitting}>
            {submitting ? 'Submitting…' : 'Complete registration'} <CheckCircle2 size={16} />
          </Button>
        </div>
      </div>
    );
  };

  const renderQuestion = (q: Question) => {
    switch (q.kind) {
      case 'choice': return renderChoice(q);
      case 'text': case 'email': case 'password': case 'date': case 'tel': case 'number':
        return (
          <div className="space-y-3">
            {q.withGoogle && (
              <>
                <button type="button" onClick={handleGoogle} disabled={submitting} className="w-full flex items-center justify-center gap-2 h-11 rounded-[12px] border border-[#E2E8F0] bg-white hover:bg-neutral-50 text-sm font-medium transition-colors disabled:opacity-50">
                  <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google logo" className="w-4 h-4" /> Continue with Google
                </button>
                {googleUser && (
                  <div className="flex items-center gap-2 text-xs bg-emerald-50 border border-emerald-200 rounded-[12px] px-3 py-2">
                    <CheckCircle2 size={14} className="text-emerald-600" /> Signed in as {googleUser.email}
                  </div>
                )}
                <div className="flex items-center gap-3"><div className="h-px flex-1 bg-[#E2E8F0]" /><span className="text-[11px] text-neutral-400 uppercase tracking-widest">or</span><div className="h-px flex-1 bg-[#E2E8F0]" /></div>
              </>
            )}
            {renderText(q)}
            {q.field && form.formState.errors[q.field] && <p className={errText}>{form.formState.errors[q.field]?.message as string}</p>}
          </div>
        );
      case 'consent': return renderConsent(q);
      case 'agreements': return renderAgreements();
      case 'avatar': return renderAvatar();
      case 'review': return renderReview();
      default: return null;
    }
  };

  const showsContinue = current && ['text', 'email', 'password', 'date', 'tel', 'number', 'consent', 'agreements', 'avatar'].includes(current.kind);

  return (
    <div className="w-full max-w-[640px] mx-auto px-3 xs:px-4 py-6 xs:py-8 sm:py-12">
      {/* Progress: Step X of Y, dots, save indicator */}
      {!completed && (
        <div className="mb-6 xs:mb-8 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-[10px] xs:text-[11px] uppercase tracking-widest text-neutral-500">
              Step {Math.min(stepIndex + 1, total)} of {total} · {progress}%
              {minutesLeft(stepIndex + 1, total) > 0 && ` · ~${minutesLeft(stepIndex + 1, total)} min left`}
              {' '}- {role === 'teacher' ? 'Educator' : role === 'learner' ? 'Learner' : 'Academy'} Registration
            </p>
            {draftSavedAt && (
              <p className="shrink-0 text-[10px] xs:text-[11px] text-neutral-400 flex items-center gap-1" title="Progress is saved on this device so you can close the tab and resume">
                <CheckCircle2 size={12} className="text-[var(--color-t4c-green)]" />
                Saved {new Date(draftSavedAt).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
            {questions.map((q, i) => (
              <span
                key={q.id}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i < stepIndex ? 'w-5 bg-[var(--color-t4c-green)]'
                    : i === stepIndex ? 'w-8 bg-[var(--color-t4c-green)]'
                      : 'w-3 bg-[#E2E8F0]'
                }`}
              />
            ))}
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">
        {completed ? (
          <motion.div key="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center py-10 space-y-6">
            <div className="mx-auto w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <CheckCircle2 size={32} className="text-[var(--color-t4c-green)]" />
            </div>
            <div>
              <h1 className="text-[26px] sm:text-[28px] font-medium tracking-tight text-[var(--color-t4c-black)]" style={{ fontFamily: 'Playfair Display, serif' }}>Registration Received</h1>
              <p className="font-sans text-sm text-neutral-600 mt-2 max-w-md mx-auto">
                {role === 'teacher'
                  ? 'Your application is logged. Upload your ID, qualifications and CV from your dashboard - an administrator reviews them and grants staff access before you enter the teaching workspace.'
                  : 'Your details, agreements and payment setup are logged. Upload any documents from your dashboard, where admissions can also request them.'}
              </p>
            </div>
            {payfastError && (
              <div className="mx-auto max-w-lg rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left">
                <p className="text-xs font-semibold text-amber-900">Payment could not start</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">{payfastError}</p>
                <p className="mt-2 text-[11px] leading-relaxed text-amber-700">Your registration is saved. You can pay any time from your dashboard, or email support@triple4c.com and we will send an invoice.</p>
              </div>
            )}
            {role === 'learner' && (form.getValues('paymentMethod') ?? '') === 'tuition' && !form.getValues('payNow') && (
              <div className="mx-auto max-w-lg rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left">
                <p className="text-xs font-semibold text-amber-900">Tuition payment deferred</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">No payment was taken today. Your registration is saved as invoice pending - pay securely any time from your dashboard, or email support@triple4c.com and we will send an invoice.</p>
              </div>
            )}
            {role === 'learner' && (form.getValues('paymentMethod') ?? '') === 'eft' && (
              <div className="mx-auto max-w-lg rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-left">
                <p className="text-xs font-semibold text-emerald-900">Pay by EFT</p>
                <div className="mt-2"><EftDetails compact showTitle={false} reference={eftReference(auth.currentUser?.uid || '')} /></div>
                <p className="mt-2 text-[11px] leading-relaxed text-emerald-800">Your application is invoice pending until admissions verifies your proof of payment. Upload the slip from your dashboard or email it to admissions@triple4c.com with your reference.</p>
              </div>
            )}
            <Button onClick={() => { window.location.href = '/dashboard'; }}>Go to Dashboard <ArrowRight size={16} className="ml-2" /></Button>
            {role === 'learner' && (
              <p className="text-xs text-neutral-600">
                Registering siblings too? After this, use{' '}
                <a href="/register-child" className="font-bold text-[var(--color-t4c-green)] underline underline-offset-2">Register a Child</a>{' '}
                from your dashboard - each child gets their own login, managed from your one guardian account.
              </p>
            )}
          </motion.div>
        ) : current ? (
          <motion.div
            key={current.id}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22 }}
          >
            <div className="rounded-[18px] border border-[#E2E8F0] bg-white/70 p-5 xs:p-7 sm:p-8 shadow-sm">
              <h1 className="text-[22px] xs:text-[26px] sm:text-[30px] font-medium tracking-tight text-[var(--color-t4c-black)] leading-tight" style={{ fontFamily: 'Playfair Display, serif' }}>
                {current.prompt}
              </h1>
              {current.helper && <p className="font-sans text-xs xs:text-sm text-neutral-600 mt-2">{current.helper}</p>}

              <div className="mt-6">{renderQuestion(current)}</div>

              {current.kind !== 'review' && (
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  {stepIndex > 0 && (
                    <Button variant="outline" onClick={back} className="gap-2"><ArrowLeft size={16} /> Back</Button>
                  )}
                  {current.optional && (
                    <button type="button" onClick={() => next(true)} className="text-xs font-bold text-neutral-600 underline underline-offset-2 hover:text-[var(--color-t4c-green)]">
                      Skip for now - complete later
                    </button>
                  )}
                  {showsContinue && (
                    <Button onClick={() => next()} className="ml-auto gap-2 min-h-11 px-6">Continue <ArrowRight size={16} /></Button>
                  )}
                </div>
              )}
            </div>
            <p className="mt-4 text-center text-[10px] font-mono uppercase tracking-widest text-neutral-400">
              {role === 'teacher' ? 'Educator' : role === 'learner' ? 'Learner' : 'Academy'} application · POPIA protected · documents after registration
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};
