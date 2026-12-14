# Document access report

**Scope:** uploaded registration and submission documents (ID scans, birth certificates,
proof of residence, school reports, transcripts, qualifications, CVs, EFT proofs, assignment
submissions) stored in Firebase Storage and referenced from Firestore.

**Revision 2 · 14 December 2026.** Updated after view-only admin document access was placed
behind a time-boxed main-admin authorisation. Source of truth: the rules and code in this
repository plus the live bucket inspection of 14 December 2026.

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
| **Teacher / lecturer (staff)** | No file listing | **All learner ledgers, including document URLs** (finding F1) | No | No | Cannot read registration files directly, but can read the URLs stored in learner records |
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

### 2.2 Outside the app (this is where access is effectively unlimited)

| Holder | Reach |
|---|---|
| **Anyone with a permanent download URL** | Full read of that document, forever, with no sign-in - the token in the URL bypasses all rules. Includes any URL copied from the ledger or seen in a screenshot/email. Tokens are revoked when a file is deleted. |
| **Anyone with a signed URL** | Read for 10 minutes, no sign-in required. |
| **Firebase project owners/editors** (Google Cloud IAM) | Full bucket access, regardless of app rules. Whoever controls the Firebase project controls every document. |
| **Service account `firebase-adminsdk-fbsvc@…`** (GitHub Actions, Cloud Functions) | Full Admin SDK access. Its key lives in the GitHub secret `FIREBASE_SERVICE_ACCOUNT`. |
| **Firebase console users** | Read/download through the console, subject to their IAM role. |
| **Soft-delete window** | Deleted objects stay recoverable for 7 days by project admins. |

## 3. Findings

**F1 - Teachers can reach every learner's document URLs (highest risk, open).**
Any staff member (`isStaff()` = admin, or role `teacher`/`lecturer`) can read `students/{uid}`,
which stores document metadata including the legacy permanent `downloadURL`. That URL bypasses
Storage rules, so a teacher could open any learner's ID, birth certificate or proof of
residence. Fix: move document metadata to an owner/guardian/admin-only location (for example
`students/{uid}/documents`), and stop writing permanent URLs.

**F2 - Permanent download tokens still exist for existing documents (open).**
New flows prefer signed links, but old URLs stay valid until files are deleted or tokens are
rotated. Fix: a one-off token-revocation pass over `registrations/` once billing is restored.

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
