import { getDownloadURL, ref, uploadBytes, uploadBytesResumable } from 'firebase/storage';
import { getFunctionsClient, getStorageClient } from './firebase';

export interface UploadedSubmissionMeta {
  path: string;
  name: string;
  size: number;
  type: string;
  downloadURL: string;
}

export const SUBMISSION_MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

/** Personal documents must never sit in a browser/shared cache. */
export const DOCUMENT_CACHE_CONTROL = 'private, max-age=0, no-store';

export function documentUploadMetadata(file: File) {
  return { contentType: file.type, cacheControl: DOCUMENT_CACHE_CONTROL };
}

export function validateSubmissionFile(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return `${file.name}: unsupported type (${file.type || 'unknown'}). Use PDF or an image (JPG, PNG, WebP).`;
  }
  if (file.size > SUBMISSION_MAX_BYTES) return `${file.name}: exceeds 10MB limit.`;
  if (file.size === 0) return `${file.name}: file is empty.`;
  return null;
}

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

/** Upload an assignment submission to submissions/{uid}/{assignmentId}/{timestamp_name}. */
export async function uploadSubmissionFile(
  file: File,
  uid: string,
  assignmentId: string,
  onProgress?: (percent: number) => void,
): Promise<UploadedSubmissionMeta> {
  const err = validateSubmissionFile(file);
  if (err) throw new Error(err);
  if (!uid) throw new Error('Sign in before uploading a submission.');
  if (!assignmentId) throw new Error('Assignment is required.');
  const path = `submissions/${uid}/${assignmentId}/${Date.now()}_${safeName(file.name)}`;
  const storage = await getStorageClient();
  const storageRef = ref(storage, path);
  if (onProgress) {
    const task = uploadBytesResumable(storageRef, file, documentUploadMetadata(file));
    await new Promise<void>((resolve, reject) => {
      task.on(
        'state_changed',
        (snap) => {
          const pct = snap.totalBytes > 0 ? Math.round((snap.bytesTransferred / snap.totalBytes) * 100) : 0;
          onProgress(pct);
        },
        reject,
        () => resolve(),
      );
    });
  } else {
    await uploadBytes(storageRef, file, documentUploadMetadata(file));
  }
  const downloadURL = await getDownloadURL(storageRef);
  return { path, name: file.name, size: file.size, type: file.type, downloadURL };
}

/** Upload a registration document to registrations/{uid}/{timestamp_name}. */
export async function uploadRegistrationDoc(
  file: File,
  uid: string,
  onProgress?: (percent: number) => void,
): Promise<UploadedSubmissionMeta> {
  const err = validateSubmissionFile(file);
  if (err) throw new Error(err);
  if (!uid) throw new Error('Sign in (Step 3) before uploading documents.');
  const path = `registrations/${uid}/${Date.now()}_${safeName(file.name)}`;
  const storage = await getStorageClient();
  const storageRef = ref(storage, path);
  if (onProgress) {
    const task = uploadBytesResumable(storageRef, file, documentUploadMetadata(file));
    await new Promise<void>((resolve, reject) => {
      task.on(
        'state_changed',
        (snap) => {
          const pct = snap.totalBytes > 0 ? Math.round((snap.bytesTransferred / snap.totalBytes) * 100) : 0;
          onProgress(pct);
        },
        reject,
        () => resolve(),
      );
    });
  } else {
    await uploadBytes(storageRef, file, documentUploadMetadata(file));
  }
  const downloadURL = await getDownloadURL(storageRef);
  return { path, name: file.name, size: file.size, type: file.type, downloadURL };
}

/** Resolve a download URL for a known Storage path. */
export async function getDownloadUrl(path: string): Promise<string> {
  const storage = await getStorageClient();
  return getDownloadURL(ref(storage, path));
}

export interface ResolvedDocumentUrl {
  url: string;
  /** 'signed' = short-lived server link, 'legacy' = permanent Firebase token. */
  source: 'signed' | 'legacy';
  expiresAt?: string;
}

/**
 * Resolve a document for viewing.
 *
 * Prefers the `getDocumentUrl` callable, which issues a 10-minute signed URL
 * and audits admin access. Falls back to the stored legacy download URL only
 * while Cloud Functions are unavailable (billing), so admissions is not
 * blocked - the fallback is logged by the viewer.
 */
export async function resolveDocumentUrl(
  path: string,
  legacyUrl?: string,
  options: { allowLegacyFallback?: boolean } = {},
): Promise<ResolvedDocumentUrl | null> {
  if (path) {
    try {
      const { httpsCallable } = await import('firebase/functions');
      const fns = await getFunctionsClient();
      const res = await httpsCallable(fns, 'getDocumentUrl')({ path });
      const data = res.data as { url?: string; expiresAt?: string };
      if (data?.url) return { url: data.url, source: 'signed', expiresAt: data.expiresAt };
    } catch {
      // Functions down or no access - try the legacy URL below when allowed.
    }
  }
  // View-only admins must never fall back to a permanent token: their access
  // is only legitimate through the authorisation-checked signed-link callable.
  if (legacyUrl && options.allowLegacyFallback !== false) {
    return { url: legacyUrl, source: 'legacy' };
  }
  return null;
}
