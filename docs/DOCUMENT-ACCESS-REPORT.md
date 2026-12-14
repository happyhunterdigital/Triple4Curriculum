# Document access report

**Scope:** uploaded registration and submission documents (ID scans, birth certificates,
proof of residence, school reports, transcripts, qualifications, CVs, EFT proofs, assignment
submissions) stored in Firebase Storage and referenced from Firestore.
**Date:** 14 December 2026 · **Source of truth:** the rules and code in this repository, plus the
live bucket inspection of 14 December 2026.

## 1. Where the data sits

| Layer | Location | Contents |
|---|---|---|
| Files | Cloud Storage `triple4curriculum.firebasestorage.app` (region US-CENTRAL1), `registrations/{uid}/…`, `submissions/{uid}/…`, `certificates/{uid}/…` | The actual documents |
| Metadata | Firestore `students/{uid}`, `teacher_applications/{uid}`, `submissions/{id}` | File names, sizes, storage paths and (legacy) permanent download URLs |
| Access trail | Firestore `audit_logs` | Document views (signed and legacy), removals, quarantine events |

## 2. Who can reach the documents, and how far that access goes

### 2.1 Through the web app (Firebase Auth + rules)

| Actor | Can list | Can read | Can upload | Can delete | Notes |
|---|---|---|---|---|---|
| **Learner / applicant (owner)** | Own files | Own files | Own files (≤10 MB, JPEG/PNG/WebP/PDF) | Own files (`write` includes delete) | Cannot read anyone else's |
| **Guardian** (`parentUid`) | Child's ledger | Child's ledger metadata + stored URL; signed link via `getDocumentUrl` | Child's profile updates only | No | Storage rules do **not** grant the guardian direct file read - their access is via the stored URL or the signed-link callable |
| **Full admin** (role `admin`, `admin:true`, not `viewOnly`) | All documents | All documents | Certificates only | Through Admin SDK flows (removal script/functions), not the client SDK | Can approve/reject, remove accounts |
| **View-only admin** (`viewOnly:true`) | Ledger metadata | Documents only through a signed link while a full admin's grant is active | No | No | Read-only by design; direct Storage reads denied by rules |
| **Teacher / lecturer (staff)** | No file listing | **All learner ledgers, including document URLs** (see finding F1) | No | No | Cannot read registration files directly, but can read the URLs stored in learner records |
| **Other signed-in user** | No | No | No | No | |
| **Anonymous visitor** | No | No | No | No | Only the avatar path is public |

### 2.2 Outside the app (this is where access is effectively unlimited)

| Holder | Reach |
|---|---|
| **Anyone with a permanent download URL** | Full read of that document, forever, with no sign-in - the token in the URL bypasses all rules. This includes any URL copied from the ledger or seen in a screenshot/email. Tokens are now revoked when a file is deleted. |
| **Anyone with a signed URL** | Read for 10 minutes, no sign-in required. |
| **Firebase project owners/editors** (Google Cloud IAM on the project) | Full bucket access, regardless of app rules. Whoever controls the Firebase project controls every document. |
| **Service account `firebase-adminsdk-fbsvc@…`** (used by GitHub Actions and Cloud Functions) | Full Admin SDK access - the most powerful key; its JSON key lives in the GitHub secret `FIREBASE_SERVICE_ACCOUNT`. |
| **Firebase console users** | Read/download through the console UI, subject to their IAM role. |
| **Soft-delete window** | Deleted objects remain recoverable for 7 days by project admins. |

## 3. Findings

**F1 - Teachers can reach every learner's document URLs (highest risk).**
`firestore.rules` lets any staff member (`isStaff()` = admin or role `teacher`/`lecturer`) read
`students/{uid}`. That record contains the document metadata, including the legacy permanent
`downloadURL`. Because that URL bypasses Storage rules, a teacher can open any learner's ID,
birth certificate or proof of residence. Recommended fix: move document metadata out of the
readable learner record into an owner/guardian/admin-only subcollection (for example
`students/{uid}/documents`) or a separate collection, and stop writing permanent URLs.

**F2 - Permanent download tokens still exist for existing documents.**
New flows prefer signed links, but old URLs remain valid until the files are deleted or the
tokens rotated. Recommended: a one-off token-revocation script over `registrations/` once the
signed-link function is deployed.

**F3 - Guardian access currently depends on the stored URL.**
Storage rules don't grant guardians direct read; when functions are unavailable the signed
link cannot be issued. Once F1/F2 are fixed, the guardian path must be explicitly preserved
(through `getDocumentUrl` or a guardian rule).

**F4 - View-only admins are now gated, but the ledger still holds URLs.**
View-only admins no longer have direct Storage read and only get signed links while
a full-admin grant is active. However, they can still read `students/{uid}` (as staff)
which stores the legacy permanent URL - that URL bypasses Storage rules. The remaining
fix is F1: move document metadata somewhere view-only admins cannot read.

**F5 - Server-side protections are not live while billing is delinquent.**
The signed-link function, upload scanner, storage erasure and retention purge are committed
but cannot deploy until the GCP billing account is settled. The permanent URLs in the ledger
keep working in the meantime.

**F6 - No bucket-level data-access log.**
Application audit entries exist, but Google Cloud does not currently record every object
read. Enabling Data Access audit logs for Storage adds that at a per-log cost.

**F7 - MFA is not enforced on admin accounts.**
Admin logins are the keys to all documents; none of the five console actions can be done
from code. See `docs/DOCUMENT-SECURITY.md` item 6.

## 4. Protections in place today

- Private bucket paths; every other Storage path denies all access.
- Upload limits: 10 MB and only JPEG/PNG/WebP/PDF.
- Owner-scoped writes; admin-gated reads; role never client-writable.
- View-only admins are denied direct document reads and only get signed links with a
  time-boxed full-admin grant.
- Documents are never public; avatars (non-sensitive) are the only public path.
- Storage is encrypted at rest (Google-managed) and TLS in transit.
- Admin document views are audited (signed-link callable and the watermarked viewer).
- Removal through the admin script deletes documents and revokes their tokens.

Committed but waiting on Cloud Functions deployment (billing): signed 10-minute links,
upload scanning/quarantine, erasure of documents on in-app removal and DSR erasure, the
90-day rejected-application purge, and the guardian signed-link path.

## 5. Recommended order of work

1. Fix F1 (move document metadata to an owner/guardian/admin-only location).
2. Restore billing, deploy functions, run the F2 token revocation, then verify guardian access.
3. Run the bucket-hardening workflow (`apply=true`) - currently blocked by billing.
4. Enforce App Check, enrol MFA for admins, enable Storage data-access logs.
5. Review admin tiers quarterly; keep the admin roster small.

## 6. Current admin roster

Full admins: `circlebackk22@gmail.com`, `happyhunterdigital@gmail.com`.
View-only admins: `admissions@triple4c.com`, `info@triple4c.com`, `support@triple4c.com`,
`beauck26@gmail.com`, `triple4curriculum@gmail.com`.
