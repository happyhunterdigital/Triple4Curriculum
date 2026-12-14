import React, { useEffect, useState } from 'react';
import { ShieldCheck, ShieldOff, Clock } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { getDb } from '../../lib/firebase';

interface Grant {
  active?: boolean;
  expiresAt?: { toMillis: () => number } | null;
  grantedByName?: string;
}

const GRANT_COLLECTION = 'document_access_grants';
const GRANT_DOC = 'window';

/**
 * Time-boxed authorisation for view-only admins to open uploaded documents.
 *
 * View-only admins are denied direct Storage reads by the rules and are only
 * served signed document links while a grant written here (by a full admin)
 * is active. The grant lives in Firestore and is checked server-side by the
 * getDocumentUrl callable, so it cannot be bypassed from the client.
 */
export const DocumentAccessGrant: React.FC = () => {
  const { currentUser, isFullAdmin, triggerToast } = useAuth();
  const [grant, setGrant] = useState<Grant | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      const [{ doc, onSnapshot }, db] = await Promise.all([import('firebase/firestore'), getDb()]);
      if (cancelled) return;
      unsub = onSnapshot(
        doc(db, GRANT_COLLECTION, GRANT_DOC),
        (snap) => setGrant(snap.exists() ? (snap.data() as Grant) : null),
        () => setGrant(null),
      );
    })();
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, []);

  const active =
    grant?.active === true && (!grant?.expiresAt || grant.expiresAt.toMillis() > Date.now());

  const write = async (nextActive: boolean, hours?: number) => {
    setBusy(true);
    try {
      const [{ doc, setDoc, addDoc, collection, serverTimestamp, Timestamp }, db] = await Promise.all([
        import('firebase/firestore'),
        getDb(),
      ]);
      const expiresAt =
        nextActive && hours ? Timestamp.fromDate(new Date(Date.now() + hours * 3600 * 1000)) : null;
      await setDoc(
        doc(db, GRANT_COLLECTION, GRANT_DOC),
        {
          active: nextActive,
          expiresAt,
          grantedBy: currentUser?.id || '',
          grantedByName: currentUser?.name || '',
          grantedAt: serverTimestamp(),
        },
        { merge: true },
      );
      await addDoc(collection(db, 'audit_logs'), {
        userId: currentUser?.id || 'unknown',
        userName: currentUser?.name || 'Admin',
        userRole: 'admin',
        action: nextActive ? 'DOCUMENT_ACCESS_GRANTED' : 'DOCUMENT_ACCESS_REVOKED',
        resource: `${GRANT_COLLECTION}/${GRANT_DOC}`,
        details: nextActive
          ? `View-only admin document access granted for ${hours} hour(s).`
          : 'View-only admin document access revoked.',
        ipAddress: 'not-collected (browser)',
        status: 'SUCCESS',
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
        createdAt: serverTimestamp(),
      });
      triggerToast({
        id: `grant_${Date.now()}`,
        title: nextActive ? 'Document access granted' : 'Document access revoked',
        message: nextActive
          ? `View-only admins may open documents for ${hours} hour(s).`
          : 'View-only admins can no longer open documents.',
        category: 'announcement',
        timestamp: 'Just now',
        read: false,
        priority: 'normal',
      });
    } catch {
      triggerToast({
        id: `grant_err_${Date.now()}`,
        title: 'Could not update access',
        message: 'Only a full admin can change document access. Please try again.',
        category: 'urgent',
        timestamp: 'Just now',
        read: false,
        priority: 'high',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs min-w-0">
        {active ? (
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
        ) : (
          <ShieldOff className="w-4 h-4 text-neutral-400 shrink-0" />
        )}
        <span className="font-bold text-neutral-800">View-only document access:</span>
        <span className={active ? 'text-emerald-800 font-semibold' : 'text-neutral-500'}>
          {active
            ? `Granted${grant?.expiresAt ? ` until ${new Date(grant.expiresAt.toMillis()).toLocaleString()}` : ' (no expiry)'}${grant?.grantedByName ? ` by ${grant.grantedByName}` : ''}`
            : 'Not granted'}
        </span>
      </div>

      {isFullAdmin ? (
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => void write(true, 24)}
            disabled={busy}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-[10px] font-bold transition"
          >
            Grant 24h
          </button>
          <button
            onClick={() => void write(true, 168)}
            disabled={busy}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-[10px] font-bold transition"
          >
            Grant 7 days
          </button>
          <button
            onClick={() => void write(false)}
            disabled={busy || !grant?.active}
            className="px-2.5 py-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 disabled:opacity-50 text-neutral-700 text-[10px] font-bold border border-neutral-200 transition"
          >
            Revoke
          </button>
        </div>
      ) : (
        <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-neutral-500">
          <Clock className="w-3 h-3" /> Ask a main admin for access
        </span>
      )}
    </div>
  );
};
