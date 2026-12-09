import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, ClipboardList, Loader2, LogIn, Plus, Users } from 'lucide-react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { BentoCard } from '../ui/Bento';
import { Input } from '../ui/input';
import { useAuth } from '../../lib/authContext';
import { auth, getDb } from '../../lib/firebase';
import { CompleteProfileCard } from './CompleteProfileCard';

interface ChildEntry {
  /** students/{id} document id — the child's own auth uid. */
  id: string;
  name: string;
  email: string;
  department: string;
  paymentStatus: string;
  missingItems: string[];
  /** True for the signed-in account's own legacy profile (students/{uid}). */
  isOwn: boolean;
}

const PHASE_LABELS: Record<string, string> = {
  Foundation: 'Foundation · Grade R-3',
  Intermediate: 'Intermediate · Grade 4-6',
  Senior: 'Senior · Grade 7-9',
  FET: 'FET · Grade 10-12',
};

/**
 * Guardian family card: lists every learner profile this signed-in
 * parent/teacher is responsible for — their own primary profile (if the
 * account itself registered as a learner) plus each linked child
 * (students/{childUid} with parentUid == this uid). Each child has their
 * own login; "Switch" signs this device into that child's account.
 */
export const ChildrenManagerCard: React.FC = () => {
  const { currentUser } = useAuth();
  const [children, setChildren] = useState<ChildEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [switchPassword, setSwitchPassword] = useState('');
  const [switchBusy, setSwitchBusy] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const uid = currentUser?.id;

  useEffect(() => {
    let cancelled = false;
    if (!uid) return;
    (async () => {
      try {
        const db = await getDb();
        const entries: ChildEntry[] = [];

        const ownSnap = await getDoc(doc(db, 'students', uid));
        if (ownSnap.exists()) {
          const d = ownSnap.data() as Record<string, any>;
          entries.push({
            id: uid,
            name: String(d.name || currentUser?.name || ''),
            email: String(d.email || currentUser?.email || ''),
            department: String(d.department || ''),
            paymentStatus: String(d.payment?.status || ''),
            missingItems: Array.isArray(d.missingItems) ? d.missingItems : [],
            isOwn: true,
          });
        }

        const childSnap = await getDocs(
          query(collection(db, 'students'), where('parentUid', '==', uid)),
        );
        childSnap.forEach((snap) => {
          if (snap.id === uid) return;
          const d = snap.data() as Record<string, any>;
          entries.push({
            id: snap.id,
            name: String(d.name || ''),
            email: String(d.email || ''),
            department: String(d.department || ''),
            paymentStatus: String(d.payment?.status || ''),
            missingItems: Array.isArray(d.missingItems) ? d.missingItems : [],
            isOwn: false,
          });
        });

        if (!cancelled) setChildren(entries);
      } catch {
        // Listing is best-effort; the dashboard stays usable without it.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [uid, currentUser?.name, currentUser?.email]);

  if (!loaded) return null;

  const switchToChild = async (child: ChildEntry) => {
    setSwitchError(null);
    setSwitchBusy(true);
    try {
      await signOut(auth);
      await signInWithEmailAndPassword(auth, child.email, switchPassword);
      window.location.href = '/dashboard';
    } catch {
      setSwitchError('Could not switch accounts. Check the password (the child may have changed it — use Forgot password on the login page).');
    } finally {
      setSwitchBusy(false);
    }
  };

  return (
    <>
      <BentoCard
        eyebrow="Family"
        title="My children"
        icon={<Users size={16} className="text-[var(--color-t4c-green)]" />}
        className="lg:col-span-4"
        action={
          <Link
            to="/register-child"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-t4c-black)] px-4 py-2 text-[11px] font-bold uppercase tracking-widest text-white transition-colors hover:brightness-110"
          >
            <Plus size={14} /> Register a child
          </Link>
        }
      >
        {children.length === 0 ? (
          <p className="text-xs leading-relaxed text-[#64748B]">
            No child profiles linked to this account yet. Register a child to create their own
            login for live classes — parents and teachers can register every child from this one account.
          </p>
        ) : (
          <ul className="space-y-3">
            {children.map((child) => (
              <li key={child.id} className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0F172A]">{child.name || 'Child'}</p>
                    <p className="truncate text-[11px] text-[#64748B]">
                      {child.email}
                      {child.department ? ` · ${PHASE_LABELS[child.department] || child.department}` : ''}
                    </p>
                  </div>
                  <span className={`ml-auto inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    child.paymentStatus === 'paid'
                      ? 'border-[#BBF7D0] bg-[#F0F7F0] text-[#166534]'
                      : 'border-[#EFD98A] bg-[#FDF6DC] text-[#92400E]'
                  }`}>
                    {child.paymentStatus === 'paid' ? 'Tuition paid' : 'Invoice pending'}
                  </span>
                </div>

                {child.isOwn ? (
                  <p className="mt-1.5 text-[11px] text-[#64748B]">You are signed in as this profile.</p>
                ) : (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setSwitchingId(switchingId === child.id ? null : child.id); setSwitchPassword(''); setSwitchError(null); }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 text-[11px] font-bold uppercase tracking-widest text-[#0F172A] transition-colors hover:border-[var(--color-t4c-green)]"
                    >
                      <ArrowRightLeft size={13} /> Switch to {child.name.split(/\s+/)[0] || 'child'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompletingId(completingId === child.id ? null : child.id)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 text-[11px] font-bold uppercase tracking-widest text-[#0F172A] transition-colors hover:border-[var(--color-t4c-green)]"
                    >
                      <ClipboardList size={13} />
                      {child.missingItems.length > 0 ? `Complete profile (${child.missingItems.length} left)` : 'Profile'}
                    </button>
                  </div>
                )}

                {switchingId === child.id && !child.isOwn && (
                  <div className="mt-3 space-y-2 rounded-xl bg-[#FAF9F5] border border-[#E2E8F0] px-3 py-3">
                    <p className="text-[11px] leading-relaxed text-[#475569]">
                      Enter <strong>{child.name.split(/\s+/)[0] || 'the child'}'s</strong> password to sign this device in as them.
                      You'll be signed out of your guardian account — sign back in with your own email/password to return.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="password"
                        autoComplete="current-password"
                        placeholder="Child's password"
                        value={switchPassword}
                        onChange={(e) => setSwitchPassword(e.target.value)}
                        className="min-w-[180px] flex-1"
                      />
                      <button
                        type="button"
                        disabled={switchBusy || switchPassword.length < 6}
                        onClick={() => void switchToChild(child)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--color-t4c-green)] px-5 text-[11px] font-bold uppercase tracking-widest text-white transition-colors hover:brightness-110 disabled:opacity-60"
                      >
                        {switchBusy ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />}
                        Switch account
                      </button>
                    </div>
                    {switchError && <p className="text-xs text-rose-600">{switchError}</p>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </BentoCard>

      {completingId && completingId !== uid && (
        <CompleteProfileCard studentId={completingId} />
      )}
    </>
  );
};
