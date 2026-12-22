/**
 * Document storage security.
 *
 * Uploaded registration documents (ID scans, birth certificates, proof of
 * residence, qualifications, CVs) are the most sensitive data T4C holds.
 * This module adds the server-side protections around them:
 *
 *  - getDocumentUrl: short-lived signed URL (10 min) instead of a permanent
 *    Firebase download token. Only the document owner or an admin may request
 *    one, and every admin access is written to audit_logs.
 *  - scanUploadedDocument: validates the real file signature (magic bytes)
 *    against the declared type, flags PDF active content, and quarantines
 *    anything that fails.
 *  - deleteUserStorage: removes a user's uploaded documents (used by account
 *    removal, DSR erasure and the retention purge).
 */
import * as admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onObjectFinalized } from "firebase-functions/v2/storage";
import { inspectDocument } from "./documentInspection";

// Imported modules evaluate before index.ts calls initializeApp(), so this
// module must not assume the default app exists.
if (!admin.apps.length) admin.initializeApp();
const db = admin.firestore();
const bucket = admin.storage().bucket();

/** Signed links live 10 minutes: enough to open a document, useless if leaked later. */
const SIGNED_URL_TTL_MS = 10 * 60 * 1000;

/** Only these prefixes hold personal documents; anything else is refused. */
const DOCUMENT_PATH = /^(registrations|submissions|certificates)\/([^/]+)\/[^/]+$/;

/** Storage prefixes deleted when a user is removed or erases their data. */
export const USER_DOCUMENT_PREFIXES = ["registrations"] as const;

function isAdminToken(token: Record<string, unknown> | undefined): boolean {
  return token?.role === "admin" || token?.admin === true;
}

/** Delete every uploaded registration document for a user. Returns the count. */
export async function deleteUserStorage(uid: string): Promise<number> {
  let deleted = 0;
  for (const prefix of USER_DOCUMENT_PREFIXES) {
    const [files] = await bucket.getFiles({ prefix: `${prefix}/${uid}/` });
    await Promise.all(
      files.map(async (file) => {
        // Revoke any permanent download token before deleting, so a copied
        // link dies even if deletion is later restored from a backup.
        try {
          await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: null } });
        } catch {
          // Metadata update is best effort; deletion below is the real fix.
        }
        await file.delete({ ignoreNotFound: true });
        deleted += 1;
      }),
    );
  }
  return deleted;
}

/**
 * Issue a short-lived signed URL for one document.
 * Owner, guardian of the owner, or admin. Admin reads are audited.
 */
export const getDocumentUrl = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  const token = request.auth?.token as Record<string, unknown> | undefined;

  const path = typeof request.data?.path === "string" ? request.data.path.trim() : "";
  const match = path.match(DOCUMENT_PATH);
  if (!match || path.includes("..")) {
    throw new HttpsError("invalid-argument", "A valid document path is required.");
  }
  const ownerUid = match[2];
  const callerIsAdmin = isAdminToken(token);

  if (ownerUid !== uid && !callerIsAdmin) {
    // Guardians may read their child's documents (parentUid on the child record).
    const child = await db.collection("students").doc(ownerUid).get();
    const guardianUid = child.data()?.parentUid;
    if (guardianUid !== uid) {
      throw new HttpsError("permission-denied", "You cannot access this document.");
    }
  }

  // View-only admins need an explicit, time-boxed authorisation from a full
  // admin. Storage rules already deny them direct reads; this closes the
  // signed-link path too.
  if (callerIsAdmin && token?.viewOnly === true && ownerUid !== uid) {
    const grant = (await db.doc("document_access_grants/window").get()).data();
    const expiresMs = typeof grant?.expiresAt?.toMillis === "function" ? grant.expiresAt.toMillis() : Infinity;
    if (grant?.active !== true || expiresMs <= Date.now()) {
      throw new HttpsError(
        "permission-denied",
        "Document access requires authorisation from a full admin.",
      );
    }
  }

  const file = bucket.file(path);
  const [exists] = await file.exists();
  if (!exists) throw new HttpsError("not-found", "Document not found.");

  const expiresAt = Date.now() + SIGNED_URL_TTL_MS;
  const [url] = await file.getSignedUrl({
    version: "v4",
    action: "read",
    expires: expiresAt,
  });

  if (callerIsAdmin) {
    await db.collection("audit_logs").add({
      userId: uid,
      userName: String(token?.name || token?.email || uid),
      userRole: "admin",
      action: "DOCUMENT_VIEW",
      resource: path,
      details: `Admin opened a registration document via signed link (expires in 10 minutes).`,
      ipAddress: "not-collected (signed url)",
      status: "SUCCESS",
      timestamp: new Date().toISOString().replace("T", " ").slice(0, 16),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      targetUid: ownerUid,
    });
  }

  return { url, expiresAt: new Date(expiresAt).toISOString() };
});

// ── Upload scanning ─────────────────────────────────────────────────────────

/**
 * Runs on every upload. Quarantines files whose bytes do not match their
 * declared type or that carry executable PDF content. Storage rules already
 * cap size and declared type; this checks what the file actually is.
 */
export const scanUploadedDocument = onObjectFinalized(async (event) => {
  const object = event.data;
  const name = object.name || "";
  if (!name.startsWith("registrations/")) return;

  const file = bucket.file(name);
  const [meta] = await file.getMetadata();
  const contentType = String(meta.contentType || "");

  // Documents are capped at 10 MB by storage rules; download is bounded.
  const [buf] = await file.download();
  const verdict = inspectDocument(buf, contentType);

  if (verdict.ok) return;

  const quarantinePath = `quarantine/${name}`;
  await file.copy(quarantinePath);
  await file.delete({ ignoreNotFound: true });
  await db.collection("audit_logs").add({
    userId: "system",
    userName: "Storage scanner",
    userRole: "system",
    action: "DOCUMENT_QUARANTINED",
    resource: name,
    details: `Upload quarantined: ${verdict.reason}. Original moved to ${quarantinePath}.`,
    ipAddress: "not-collected (storage trigger)",
    status: "SUCCESS",
    timestamp: new Date().toISOString().replace("T", " ").slice(0, 16),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
});
