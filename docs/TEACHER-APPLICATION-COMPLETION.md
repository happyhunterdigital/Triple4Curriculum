# Teacher applicants: finishing and re-submitting applications

How an incomplete teacher application gets completed, and how an applicant
replaces documents already submitted. Built after the December 2026
diagnostic found 13 of 14 applications incomplete (the pre-restructure
email-upload failure meant most October/November applicants had no
documents on file at all).

## Who this applies to

Anyone with a `teacher_applications/{uid}` record in status `pending`:
applicants who deferred items during sign-up, applicants whose uploads
failed under the old flow, and applicants who simply want to replace a
document with a clearer scan before approval. Approved or rejected
applications are locked — corrections then go through admissions.

## How to finish an incomplete application (applicant steps)

1. **Sign in** at `/login` with the email and password used for the
   application, or **Continue with Google** if they registered with
   Google. Forgotten email-account passwords use the “Forgot password?”
   reset flow (Google-only accounts have no T4C password — use the
   Google button).
2. **Open the dashboard.** Pending applicants land on the learner
   dashboard (their role claim is still learner until approval); the
   same completion card also exists on the teacher dashboard.
3. **Find “Complete your teaching application.”** The yellow card names
   every outstanding item in plain language (for example: ID document,
   Address proof, Qualifications, CV / resume, Tax identification
   number, Banking details). “Remind me later” dismisses it for the
   session.
4. **Fill only what is missing.** Typed fields appear only when absent:
   government ID number, teaching certificate number, tax ID, banking
   details flag, background-check consent tickbox, and the
   proof-of-address confirmation. ID and tax numbers are stored masked
   (`****` + last 3) under POPIA; banking stores a “provided” flag only,
   never the raw details.
5. **Upload missing documents** in the four upload boxes (see below).
   Partial saves are fine — save with at least one change, the card
   re-lists what remains, and the dashboard registration panel always
   shows the live pending list.
6. **Save.** The application updates in place; `missingItems` and
   `profileComplete` are recomputed and stored. Nothing about the
   application status changes — review stays with admissions.
7. **Track and wait.** The registration panel on the dashboard shows
   the application status and outstanding items at any time. Once an
   administrator approves in `/admin/approvals` and grants the teacher
   role, the applicant signs out and back in and lands on the teacher
   dashboard.

## Re-submitting / replacing documents already uploaded

While the application is pending, the completion card always shows the
four document boxes with the **current files pre-loaded** as removable
chips (file name and size):

- **Photo ID** — `identity.idDocuments`
- **Proof of address** — `identity.addressDocuments` (plus the
  confirmation tickbox when verification is still outstanding)
- **Degree / certificate scans** — `qualifications.documents` (multiple)
- **Resume / CV** — `professional.documents`

To replace a document: remove the old file (✕ on its chip), upload the
new one (drag & drop, browse, or phone camera/gallery; JPG, PNG, WebP
or PDF, max 10 MB each), then **Save documents**. Saving writes the
current sets back (kept − removed + added) and recomputes completeness.
Pressing Save with no changes reports “No changes to save yet.”
Removed files are unlinked from the application immediately; their
Storage objects remain orphaned under `registrations/{uid}/` until
retention cleanup — admins always see the current linked set in the
approvals document viewer.

Re-submission stops the moment the application leaves `pending`:
approved and rejected applications are locked to everyone except full
admins.

## What happens if they re-run onboarding instead

Returning applicants who submit `/onboarding` again are recognised
(existing account sign-in fallback), detected as existing applicants
**before** any files upload, and redirected to the dashboard — where
the completion card handles everything. Their original application is
never overwritten by a fresh wizard run, and no orphaned uploads are
created.

## Security guardrails (firestore.rules)

- Owner updates: signed-in owner only, only while `status == 'pending'`
- Immutable by the client: `status`, `verificationStatus`, `role`,
  `backgroundCheck.status`, `reviewedAt`, `reviewedBy`
- Delete: full admins only (reason-gated removal, see ADMIN-ACCESS.md)
- Uploads: owner-write to `registrations/{uid}/…`, owner/admin read
  (storage.rules); ID/tax stored masked; banking flag-only

## Admin view after completion

`/admin/approvals` → Teachers: the documents counter (`x/4`) and
“Missing: …” line are computed live from the linked document sets, the
CSV export carries the same column, and the stored `missingItems` on
the record is refreshed by every applicant save. The read-only Actions
diagnostic **“List incomplete teachers”** re-runs the same checks over
all applications on demand.
