import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X, ShieldCheck, Loader2, AlertTriangle, RefreshCw } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { resolveDocumentUrl, type ResolvedDocumentUrl } from '../../lib/storage';

export interface ViewableDocument {
  name: string;
  size: number;
  type: string;
  path?: string;
  downloadURL?: string;
}

interface SecureDocumentModalProps {
  document: ViewableDocument | null;
  onClose: () => void;
  /** Context label, e.g. the applicant's name. */
  subject?: string;
}

const fmtSize = (bytes: number) => {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
};

/**
 * Admin document viewer for uploaded registration files.
 *
 * - Resolves a 10-minute signed URL through the `getDocumentUrl` callable
 *   (audited server-side); falls back to the stored legacy URL only while
 *   functions are unavailable, and logs that fallback to audit_logs.
 * - Overlays a watermark of the viewer's identity + timestamp so any
 *   screenshot or photo of the screen is traceable to the admin who opened it.
 * - Offers no download control; PDFs render with the toolbar suppressed.
 */
export const SecureDocumentModal: React.FC<SecureDocumentModalProps> = ({ document, onClose, subject }) => {
  const { currentUser, isFullAdmin } = useAuth();
  // View-only admins only see documents through an authorised signed link.
  const isViewOnlyAdmin = currentUser?.role === 'admin' && !isFullAdmin;
  const [resolved, setResolved] = useState<ResolvedDocumentUrl | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const openedAt = useMemo(() => new Date(), [document?.path, attempt]);

  const load = useCallback(async () => {
    if (!document) return;
    setStatus('loading');
    setResolved(null);
    try {
      const result = await resolveDocumentUrl(document.path || '', document.downloadURL, {
        allowLegacyFallback: !isViewOnlyAdmin,
      });
      if (!result) {
        setStatus('error');
        return;
      }
      setResolved(result);
      setStatus('ready');
      if (result.source === 'legacy') {
        // The permanent-token fallback is not audited server-side: record it.
        try {
          const [{ addDoc, collection, serverTimestamp }, db] = await Promise.all([
            import('firebase/firestore'),
            (await import('../../lib/firebase')).getDb(),
          ]);
          await addDoc(collection(db, 'audit_logs'), {
            userId: currentUser?.id || 'unknown',
            userName: currentUser?.name || 'Admin',
            userRole: 'admin',
            action: 'DOCUMENT_VIEW',
            resource: document.path || document.name,
            details: `Admin opened a registration document via the legacy permanent link (signed-link service unavailable). Viewer: ${currentUser?.email || 'unknown'}.`,
            ipAddress: 'not-collected (browser)',
            status: 'SUCCESS',
            timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
            createdAt: serverTimestamp(),
          });
        } catch {
          // Audit is best effort in the fallback path; access still requires admin auth.
        }
      }
    } catch {
      setStatus('error');
    }
  }, [document, currentUser?.id, currentUser?.name, currentUser?.email, isViewOnlyAdmin]);

  useEffect(() => {
    void load();
  }, [load, attempt]);

  // Blob URLs created by the SDK path hold file bytes in memory: release them.
  useEffect(() => () => {
    if (resolved?.source === 'sdk' && resolved.url.startsWith('blob:')) {
      URL.revokeObjectURL(resolved.url);
    }
  }, [resolved]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!document) return null;

  const isImage = (document.type || '').startsWith('image/');
  const isPdf = document.type === 'application/pdf' || /\.pdf$/i.test(document.name);
  const stamp = `${currentUser?.email || currentUser?.name || 'admin'} · ${openedAt.toISOString().replace('T', ' ').slice(0, 16)} UTC`;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-black/70" role="dialog" aria-modal="true" aria-label={`View ${document.name}`}>
      <div className="relative w-full max-w-5xl h-[90vh] bg-white border border-neutral-300 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-[#FAF9F5] border-b border-neutral-300 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--color-t4c-black)] truncate">{document.name}</p>
            <p className="text-[10px] font-mono text-neutral-500 truncate">
              {fmtSize(document.size)}{document.type ? ` · ${document.type}` : ''}{subject ? ` · ${subject}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {resolved?.source === 'signed' && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-1">
                <ShieldCheck className="w-3 h-3" /> Signed · 10 min
              </span>
            )}
            {resolved?.source === 'sdk' && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-1">
                <ShieldCheck className="w-3 h-3" /> Rules-checked
              </span>
            )}
            {resolved?.source === 'legacy' && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider text-amber-900 bg-amber-50 border border-amber-200 px-2 py-1">
                <AlertTriangle className="w-3 h-3" /> Legacy link · logged
              </span>
            )}
            <button onClick={() => setAttempt(a => a + 1)} className="p-1.5 text-neutral-600 hover:text-[var(--color-t4c-black)]" title="Reload document">
              <RefreshCw className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="p-1.5 text-neutral-600 hover:text-[var(--color-t4c-black)]" title="Close" aria-label="Close viewer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Document */}
        <div className="relative flex-1 overflow-hidden bg-neutral-100" onContextMenu={e => e.preventDefault()}>
          {status === 'loading' && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-neutral-600 font-mono text-xs">
              <Loader2 className="w-4 h-4 animate-spin" /> Resolving secure link...
            </div>
          )}
          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertTriangle className="w-6 h-6 text-amber-600" />
              <p className="text-sm font-semibold text-neutral-800">Could not open this document.</p>
              <p className="text-xs text-neutral-600 max-w-[46ch]">
                {isViewOnlyAdmin
                  ? 'Document access requires authorisation from a main admin. Ask a full admin to grant access, then retry. If access was granted, the secure link service may be temporarily unavailable.'
                  : 'The secure link service may be unavailable, or the file was removed. Ask the applicant to re-upload, or check the Firebase console. You can retry with the reload button.'}
              </p>
            </div>
          )}
          {status === 'ready' && resolved && isImage && (
            <img
              src={resolved.url}
              alt={document.name}
              draggable={false}
              onContextMenu={e => e.preventDefault()}
              className="absolute inset-0 m-auto max-h-full max-w-full object-contain"
            />
          )}
          {status === 'ready' && resolved && isPdf && (
            <iframe
              src={`${resolved.url}#toolbar=0&navpanes=0&scrollbar=0`}
              title={document.name}
              className="absolute inset-0 w-full h-full bg-white"
            />
          )}
          {status === 'ready' && resolved && !isImage && !isPdf && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-xs text-neutral-600">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              Preview is not supported for this file type. Ask for a PDF or image version.
            </div>
          )}

          {/* Traceable watermark: repeated across the whole document area. */}
          <div className="absolute inset-0 pointer-events-none select-none overflow-hidden" aria-hidden="true">
            <div className="absolute inset-[-20%] flex flex-wrap items-center justify-center gap-x-10 gap-y-8 -rotate-[24deg] opacity-[0.09]">
              {Array.from({ length: 24 }).map((_, i) => (
                <span key={i} className="text-[11px] font-mono font-bold uppercase tracking-wider text-black whitespace-nowrap">
                  {stamp}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2 bg-[#FAF9F5] border-t border-neutral-300 flex items-center justify-between text-[10px] font-mono text-neutral-500 uppercase tracking-wider shrink-0">
          <span>Access is logged · do not screenshot or share</span>
          <span>{stamp}</span>
        </div>
      </div>
    </div>
  );
};
