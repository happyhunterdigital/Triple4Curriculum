# Document security: uploaded registration documents

Uploaded documents (learner/parent ID scans, birth certificates, proof of residence,
transcripts, qualifications, CVs, EFT proofs) are the most sensitive data T4C holds.
This is the complete protection plan and its current status.

## Where documents live

| Item | Value |
|---|---|
| Storage path | `registrations/{uid}/…` (also `submissions/`, `certificates/`) |
| Ledger | `students/{uid}`, `teacher_applications/{uid}` (metadata + path) |
| Rules | `storage.rules` - owner write (10 MB, JPEG/PNG/WebP/PDF), owner/guardian/admin read, everything else deny |
| Access | owner, guardian (`parentUid`), admins (view-only may read, never write) |

## Status of the ten protections

### 1. Storage erasure and retention purge - enforced in code
- Account removal (`removeTeacher`, `removeStudent`, interim `remove-user.mjs`)
  deletes the user's registration documents and revokes their download tokens.
- DSR erasure (`eraseMyData`) deletes the uploaded documents as well as
  anonymising the Firestore records.
- The daily `purgeExpired` sweep deletes documents of **rejected** teacher
  applications **90 days** after the decision and clears the URLs from the
  record. The decision itself stays for audit.
- Deploy note: functions apply once Cloud Functions are deployable (billing).

### 2. Short-lived links instead of permanent download URLs - enforced in code
- New uploads store the **storage path only**: no permanent Firebase download URL is
  written to Firestore, and the object's bearer token is cleared best-effort right after
  upload (`clearDownloadToken`).
- The viewer resolves documents in order: `getDocumentUrl` callable (10-minute signed URL,
  audited, grant-checked for view-only admins) → rules-checked Storage SDK byte fetch
  (owner/full admin, local blob URL) → legacy stored URL only while functions are down and
  never for view-only admins.
- Existing objects: the **Revoke document download tokens** workflow
  (`scripts/revoke-document-tokens.mjs`) clears leftover tokens. Dry-run is the default; it
  is currently blocked by the delinquent billing account.
- Removal/erasure deletes the files themselves, which kills any URL pointing at them.
- New uploads set `Cache-Control: private, max-age=0, no-store` so documents
  never sit in a browser or proxy cache.

### 3. Access trail - enforced in code
- Every admin signed-link request writes `audit_logs` (`DOCUMENT_VIEW`, actor,
  target uid, path).
- The legacy fallback is logged client-side by the viewer.
- Quarantined uploads are logged (`DOCUMENT_QUARANTINED`).
- View-only admins only receive document links while a full admin has granted
  access (see "View-only authorisation" below); grants and revocations are audited.

### 3a. View-only authorisation - enforced in code
- `storage.rules` denies view-only admins direct reads of `registrations/`,
  `submissions/` and `certificates/` files (owner or full admin only).
- `getDocumentUrl` refuses view-only admins unless
  `document_access_grants/window` has `active: true` and is not expired.
- The Admin Approvals page shows the grant state; a full admin can grant 24 hours,
  7 days, or revoke. View-only admins can never write the grant.
- The viewer never falls back to a permanent legacy URL for view-only admins.

### 4. Bucket hardening - console / workflow
Run the **Harden storage bucket** workflow (inspect by default; `apply=true` to enforce):
- Uniform bucket-level access
- Public access prevention
- Removal of any `allUsers` / `allAuthenticatedUsers` bindings
- Lifecycle: `quarantine/` objects deleted after 90 days
- Versioning is deliberately off (storage cost); soft delete is reported by the inspect step.
- Recommended in the console afterwards: a Cloud Storage budget/alert, and
  enabling **Data Access audit logs** for Storage Admin read (costs per log volume).

### 5. App Check - code ready, console enforcement needed
- The app initialises App Check (reCAPTCHA v3) whenever `VITE_RECAPTCHA_SITE_KEY`
  is set (`src/lib/firebase.ts`).
- Firebase console → **App Check → APIs** → enforce for **Cloud Storage**,
  **Cloud Firestore** and **Cloud Functions**. Do this after the site has been
  running with tokens for a few days; enforcement without a valid key locks
  clients out.
- Register the debug token for local development (`VITE_APPCHECK_DEBUG_TOKEN`).

### 6. MFA on admin accounts - account/console action
Admin logins are the keys to every family's documents.
- Google/Gmail admins: turn on 2-Step Verification at myaccount.google.com.
- Workspace admins: Security → 2-step verification → enforcement for the org.
- Firebase console → Authentication → Settings → enable **TOTP MFA**, then each
  admin enrols in Account settings.
- Keep the admin list small (currently two full admins, five view-only).

### 7. Malware / content scanning - enforced in code
- `scanUploadedDocument` runs on every upload: magic bytes must match the
  declared type, and PDFs carrying `/JavaScript`, `/JS`, `/Launch`,
  `/EmbeddedFile` or `/RichMedia` are quarantined to `quarantine/…`, deleted from
  the live bucket and logged.
- Next step if volume grows: a full antivirus engine (ClamAV on Cloud Run)
  subscribed to the same bucket. The heuristic layer above needs no extra cost.

### 8. Admin viewer hardening - enforced in code
- `SecureDocumentModal` renders the document with a repeating watermark of the
  admin's email + UTC timestamp, disables the download control, suppresses the
  PDF toolbar and context menu, and shows whether the link is signed or legacy.
- Access is logged as in item 3.

### 9. Retention policy - documented (see table below)
Privacy Policy updated to state document retention.

### 10. Least privilege and operations
- Audited 14 Dec 2026: the **only human principal** on the Google Cloud project is
  `happyhunterdigital@gmail.com` (`roles/owner`); no other users, groups or domains.
- The deploy service account `firebase-adminsdk-fbsvc@…` has **one user-managed key**
  (`3eadedb…a04d`, created 21 Aug 2026), stored only in the GitHub secret
  `FIREBASE_SERVICE_ACCOUNT`. Rotation: create a key → update the secret → verify a deploy →
  delete the old key.
- Admin accounts: full admins only for people who must approve/remove; view-only for
  everyone else. Re-run **Bootstrap admins** after any change.
- Do not download documents locally; if one is needed for a legal process, record why in
  `audit_logs`.

## Retention schedule

| Record | Retention |
|---|---|
| Registration documents (active learner/teacher) | While enrolled, deleted on removal |
| Registration documents (rejected application) | 90 days after decision, then deleted |
| Registration documents (DSR erasure) | Deleted immediately |
| Enrolment & assessment records | Per applicable education law archive period (anonymised on erasure) |
| Contact/marketing messages | 12 months after last contact |
| Audit logs | 2 years, then anonymised |

## Code references

- `functions/src/storageSecurity.ts` - signed links, scanner trigger, deletion helper
- `functions/src/documentInspection.ts` - pure scanner heuristics (unit-tested)
- `functions/src/retention.ts` - erasure + rejected-application purge
- `scripts/remove-user.mjs` - interim removal path (documents included)
- `src/components/admin/SecureDocumentModal.tsx` - watermarked viewer
- `src/lib/storage.ts` - upload metadata + `resolveDocumentUrl`
- `storage.rules`, `firestore.rules` - access control
- `.github/workflows/harden-storage.yml`, `storage-lifecycle.json` - bucket settings
