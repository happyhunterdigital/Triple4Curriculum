# Document access report

**Scope:** uploaded registration and submission documents (ID scans, birth certificates,
proof of residence, school reports, transcripts, qualifications, CVs, EFT proofs, assignment
submissions) stored in Firebase Storage and referenced from Firestore.

**Revision 3 · 14 December 2026.** Updated after the outside-the-app access paths were
audited and hardened: path-only storage for new documents, SDK-based document access, a
token-revocation workflow, and a project IAM/service-account audit. Source of truth: the
rules and code in this repository plus the live bucket and IAM inspection of 14 December 2026.

## 1. Where the data sits

| Layer | Location | Contents |
|---|---|---|
| Files | Cloud Storage `triple4curriculum.firebasestorage.app` (region US-CENTRAL1): `registrations/{uid}/…`, `submissions/{uid}/…`, `certificates/{uid}/…` | The actual documents |
| Metadata | Firestore `students/{uid}`, `teacher_applications/{uid}`, `submissions/{id}` | File names, sizes, storage paths and (legacy) permanent download URLs |
| Authorisation | Firestore `document_access_grants/window` | Time-boxed grant written only by full admins |
| Access trail | Firestore `audit_logs` | Document views (signed and legacy), grants/revocations, removals, quarantine events |

## 2. Who can reach the documents, and how far that access goes

### 2.1 Through the web app (Firebase Auth + rules)

| Actor | Can list | Can read | Can upload | Can delete | Notes |
|---|---|---|---|---|---|
| **Learner / applicant (owner)** | Own files | Own files | Own files (≤10 MB, JPEG/PNG/WebP/PDF) | Own files (`write` includes delete) | Cannot read anyone else's |
| **Guardian** (`parentUid`) | Child's ledger | Child's ledger metadata + stored URL; signed link via `getDocumentUrl` | Child's profile updates only | No | Storage rules do **not** grant guardians direct file read - access is via the stored URL or the signed-link callable |
| **Full admin** (2 people) | All documents | All documents | Certificates only | Through Admin SDK flows (removal script/functions), not the client SDK | Can approve/reject, remove accounts, grant/revoke document access |
| **View-only admin** (5 people) | Ledger metadata | **Only signed links while a full admin's grant is active** | No | No | Direct Storage reads are denied by the rules; the viewer refuses legacy URLs |
| **Teacher / lecturer (staff)** | No file listing | Learner records only - **not** document metadata (counts only) | No | No | Document metadata moved to `students/{uid}/private_documents`, which staff cannot read |

**Resolved 14 December 2026 (F1):** learner document metadata (paths and legacy URLs) was
moved from the staff-readable learner record into `students/{uid}/private_documents`,
readable only by the learner, their guardian and admins. The learner record keeps only
numeric `documentCounts`. Existing records were migrated (24 learners scanned, 2 documents
moved, re-run confirms 0 remaining) and the Firestore rules are deployed.
| **Other signed-in user** | No | No | No | No | |
| **Anonymous visitor** | No | No | No | No | Only the avatar path is public |

**How the view-only gate works**

1. `storage.rules` allow document reads only for the owner or a full admin. View-only admins are
   denied at the Storage layer regardless of the app UI.
2. The `getDocumentUrl` callable additionally refuses view-only admins unless
   `document_access_grants/window` is `active: true` and unexpired.
3. Only full admins can write the grant (Firestore rules require `isFullAdmin()` and
   `grantedBy == request.auth.uid`). Grants last 24 hours or 7 days and can be revoked; each
   grant/revocation is audited with the granting admin's name.
4. The viewer never falls back to a permanent legacy URL for view-only admins.

### 2.2 Outside the app (audited 14 December 2026)

| Holder | Reach today | Hardening |
|---|---|---|
| **Permanent download URL holder** | A URL copied from an old ledger record still reads that file forever, with no sign-in - the token bypasses all rules. | New uploads store the **path only** (no permanent URL is written anywhere), and the viewer resolves documents through rules-checked SDK access or 10-minute signed links. The **Revoke document download tokens** workflow clears the tokens left on existing objects; it is ready but blocked by the delinquent billing account (Cloud Storage refuses even listing until billing is settled). |
| **Signed URL holder** | Reads one file for **10 minutes**, no sign-in required. | Deliberate: links are short-lived, per-file and issued only after an owner/guardian/grant-authorized admin check. |
| **Firebase project owners/editors** | Full bucket control regardless of app rules. | Audited: the **only human principal on the project is `happyhunterdigital@gmail.com` (roles/owner)**. No other users, groups or domains have project IAM. 2FA on that Google account is the remaining control (account action). |
| **Service account `firebase-adminsdk-fbsvc@…`** | Full Admin SDK access; its key powers GitHub Actions and deploys. | Audited: **exactly one user-managed key exists** (`3eadedb30dafc029d5a65b9750a03b474c02a04d`, created 21 Aug 2026). The key lives only in the GitHub secret `FIREBASE_SERVICE_ACCOUNT`. Rotation procedure: create a new key, update the secret, verify a deploy, delete the old key. It also holds broad project roles (`editor` plus service-specific admin roles) required for deploys - review roles if the workflow is ever split. |
| **Firebase console users** | Read/download through the console, subject to IAM role. | Same single owner principal as above. |
| **Soft-delete window** | Deleted objects stay recoverable for **7 days** by project admins. | Intentional recovery window; documented, not disabled. |
| **Data-access logging** | No per-object read log by default. | Enable Data Access audit logs for Cloud Storage in the console (per-log cost); the application already audits admin views, grants and removals. |

**Bottom line:** the only permanent, unauthenticated path (token URLs) is closed for new
documents and has a revocation workflow for old ones; the remaining out-of-app access is
inherent to Google Cloud project ownership (one named human owner plus the deploy service
account), mitigated by 2FA and key rotation rather than by application rules.

## 3. Findings

**F1 - Teachers could reach every learner's document URLs (RESOLVED 14 Dec 2026).**
Staff can read `students/{uid}` for teaching, and that record used to store document paths
and legacy permanent URLs. Document metadata now lives in `students/{uid}/private_documents`,
readable only by the learner, guardian and admins; the learner record keeps numeric counts.
Rules deployed, existing data migrated.

**F2 - Permanent download tokens on existing documents (partly resolved).**
New uploads no longer write a permanent URL to the ledger, and the viewer prefers signed links or
rules-checked SDK access. Old URLs stay valid until their tokens are revoked: the
**Revoke document download tokens** workflow does exactly that, but Cloud Storage refuses
operations while billing is delinquent. Run it once billing is restored.

**F3 - Guardian access depends on the stored URL (open).**
Storage rules don't grant guardians direct read, and when functions are unavailable the signed
link cannot be issued. Once F1/F2 are fixed, the guardian path must be explicitly preserved.

**F4 - View-only admins are gated, but the ledger still holds URLs (partly resolved).**
View-only admins no longer have direct Storage read and only receive signed links during an
active grant. Residual exposure: as staff they can still read the learner ledger, which stores
legacy URLs; and during a grant they can open any family's document, with access audited.
Closing the residual requires F1.

**F5 - Server-side protections are not live while billing is delinquent (open).**
Signed links, the upload scanner, document erasure, the retention purge and the grant check are
committed but cannot deploy until the GCP billing account is settled. Legacy URLs keep working
in the meantime.

**F6 - No bucket-level data-access log (open).**
Application audit entries exist, but Google Cloud does not record every object read unless
Data Access audit logs for Storage are enabled (per-log cost).

**F7 - MFA is not enforced on admin accounts (open).**
Admin logins are the keys to all documents. See `docs/DOCUMENT-SECURITY.md` item 6.

## 4. Protections in place today

- Private bucket paths; every other Storage path denies all access.
- Upload limits: 10 MB, only JPEG/PNG/WebP/PDF.
- Owner-scoped writes; admin-gated reads; role is never client-writable.
- Documents are never public; avatars (non-sensitive) are the only public path.
- Storage is encrypted at rest (Google-managed) and TLS in transit.
- New documents are stored **path-only** - no permanent download URL exists in the ledger.
- Learner document metadata lives in a restricted subcollection, never on the staff-readable
  learner record.
- The only human principal on the Google Cloud project is the owner account; the deploy
  service account has one user-managed key.
- View-only admin document reads are denied by rules and gated by a time-boxed,
  revocable, audited full-admin grant.
- Admin document views are audited (signed-link callable and the watermarked viewer).
- Removal through the admin script deletes documents and revokes their tokens.

Committed but waiting on Cloud Functions deployment (billing): signed 10-minute links,
the grant check inside `getDocumentUrl`, upload scanning/quarantine, document erasure on
in-app removal and DSR erasure, the 90-day rejected-application purge, and the guardian
signed-link path.

## 5. Recommended order of work

1. Fix F1 (move document metadata to an owner/guardian/admin-only location).
2. Restore billing, deploy functions, run the F2 token revocation, verify guardian access.
3. Run the bucket-hardening workflow (`apply=true`) - currently blocked by billing.
4. Enforce App Check, enrol MFA for admins, enable Storage data-access logs.
5. Review admin tiers quarterly; keep the admin roster small.

## 6. Current admin roster

Full admins: `circlebackk22@gmail.com`, `happyhunterdigital@gmail.com`.
View-only admins: `admissions@triple4c.com`, `info@triple4c.com`, `support@triple4c.com`,
`beauck26@gmail.com`, `triple4curriculum@gmail.com`.
