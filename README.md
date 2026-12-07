# Triple 4 Curriculum Online School (T4C)

React 19 + TypeScript + Vite + Firebase. Demo LMS build, statically hosted on
Firebase Hosting (`triple4c.com`), data live in Cloud Firestore.

> **Status: Hardened pilot -- real learner data allowed for the capped pilot
> cohort only.** Server-side enforcement (XP/grades/roles/audit) lives in
> Cloud Functions; access control is claims-only via `firestore.rules`. Open
> enrolment and in-app payments remain gated on Phases 2-3 (see "Go-live plan"
> below). Pilot guardrails and runbook: `docs/PILOT-RUNBOOK.md`.

## Quick start

```bash
bun install
cp .env.example .env   # fill VITE_FIREBASE_* from Firebase Console
bun run dev            # vite on :5173
```

Build / verify:

```bash
bun run lint     # tsc --noEmit
bun run test     # vitest (role mapping, registry integrity)
bun run build    # tsc + vite build -> dist/
```

Seed the catalog (departments, courses, lectures, timetable, assignments,
badges, announcements) plus demo accounts - one click, no local keys needed:

- GitHub: Actions tab > "Seed Firestore (manual)" > Run workflow
  (uses the repo's `FIREBASE_SERVICE_ACCOUNT` secret; catalog skips
  collections that already have data).

Demo account addresses and passwords are **delivered privately** (seed
workflow `demo_password` input / team channel) - never committed here.
Rotate via that workflow input or delete them in Firebase Console >
Authentication.

Or seed locally: `FIREBASE_SERVICE_ACCOUNT_JSON='{...}' bun run seed`
(`DEMO_PASSWORD='...' bun scripts/seed-users.mjs` for the accounts).

After seeding, set custom claims once (claims-only rules require them):
`FIREBASE_SERVICE_ACCOUNT_JSON='{...}' bun run set-claims`
(dry-run first with `DRY_RUN=1`).

User-linked collections (submissions, attendance, learner progress,
notifications, messages, audit logs) populate through real app use.

## Architecture (one pattern: Firebase)

- **Hosting** serves `dist/` (`firebase.json`, rewrites to `/index.html`).
- **Auth**: Firebase email/Google sessions (`src/lib/authContext.tsx`).
  Authorisation roles come from **custom claims** (`src/lib/claims.ts`), the
  same source `firestore.rules` reads. Profile docs (`users/{uid}`, fallback
  `students|teachers/{uid}`) only supply display fields and can never elevate
  a role. Self-registration always creates a learner; staff roles are granted
  by an admin through `setCustomRole`.
- **Video**: provider-agnostic (`src/lib/video.ts`). Lectures play from YouTube
  (unlisted, privacy-enhanced) or a direct MP4/HLS URL; live classes use
  Google Meet links with an embedded Jitsi fallback. See
  `docs/VIDEO-STRATEGY.md` for the path to an owned streaming pipeline.
- **Data**: every screen reads/writes Firestore through one client,
  `src/lib/api.ts` - same function names the UI has always used, now backed
  by SDK calls. No `/api/*` endpoints exist.
- **Static catalog**: `src/data/curriculum.ts` (registry text) ships in the
  bundle; everything else is Firestore content (seed it, see above).
- **Rules** (`firestore.rules`): owner-scoped writes, staff-gated management
  calls, admin-only audit reads, role field immutable from clients.
- **Website registrations**: `/admin/registrations` folds `users`, `students`
  and `teacher_applications` into one row per email (`src/lib/registrations.ts`),
  so the intake reads as people rather than collections. Admin-provisioned
  directory stubs and admin accounts are excluded; rows with a sign-in account
  but no form show as "Account only".
- **Removing staff**: `/admin/users` → **Remove** demands a reason category,
  at least 20 characters of detail and a typed `REMOVE` before anything is
  sent. The admin-only `removeTeacher` function revokes the teacher claim,
  disables sign-in, deletes `teachers/{uid}`, keeps an archived `users/{uid}`
  stub (grades/attendance still reference it) and writes the reason to
  `audit_logs`. Gate rules live in `src/lib/teacherRemoval.ts` and are
  re-validated server-side in `functions/src/index.ts`.
- **Video**: live classes via Google Meet (auto-recorded to Drive), recorded
  classes sync hands-off Drive → YouTube **unlisted** → `lectures.videoUrl`
  (`functions/src/youtubeSync.ts`, one-time OAuth via
  `node scripts/youtube-auth.mjs`). Playback uses `youtube-nocookie` embeds —
  Firebase never serves video bytes.

## Routes (frontend)

React Router with guards (`src/components/RequireAuth.tsx`):

- Public: `/dashboard` (guest landing), `/onboarding`, `/privacy`, marketing pages
- Signed-in: `/lectures`, `/timetable`, `/assignments`, `/attendance`,
  `/discussions`, `/notices`, `/certificates`, `/classroom`, `/live`
  (Google Meet opens externally, Jitsi embeds; attendance recorded on join)
- Lecturer: `/teach`, `/teach/grading`, `/teach/classes`, `/teach/authoring`,
  `/teach/attendance`, `/learn/progress`
- Admin: `/admin`, `/admin-dashboard`, `/admin/users`, `/admin/registrations`
  (website sign-ups joined by email), `/admin/timetable`,
  `/admin/announcements`, `/admin/audit`, `/admin/reports`

The navbar logo and Home button both return to `/dashboard`.

## What changed in the Firebase migration

- Deleted: `server.ts`, `server/`, `src/server/` (mock DB), server-side
  vitest suites, dead `Header.tsx` (role-switcher), `metadata.json`.
- `package.json` is client-only Vite (`dev`, `build`, `preview`, `test`,
  `seed`); express/cors/helmet/rate-limit/dotenv/supertest/tsx removed.
- AI quiz calls the server-side `generateQuiz` callable, else bundled
  fallback questions (no client Gemini key).
- Staff provisioning (`AdminUsers`) creates directory profiles that activate
  when the person registers with the same email.

## Go-live plan

Completed (verified against staging, see deploy checklist):
- Phase 0 security hardening: claims-only `firestore.rules`, scoped
  `storage.rules`, server-side quiz callable, fixed deep-link
  `actionUrl`s.
- Wave 0: App Check enforcement, custom-claims migration for all staff,
  all secrets in Secret Manager, indexes deployed, staging rehearsal
  passed.
- Phase 1 backend trust layer: XP/grades/roles in Functions
  (`completeLectureAndAwardXP`, `gradeSubmission`, `setCustomRole`),
  `writeAudit` functions-only with per-IP quotas, `generateQuiz` quota
  + cache, App Check verified end-to-end, persistent Firestore cache.

Remaining before open enrolment:
- Phase 2 cost/correctness: paged reads, `getCountFromServer` totals,
  bounded staff queries.
- Phase 3 payments/comms: PayFast production credentials + notify URL,
  Resend `sendEmailNudge`, `createCertificate`.
- Phase 4 compliance: `docs/DPIA.md`, `functions/src/retention.ts`
  (`purgeExpired`, `exportMyDataStrict`, `eraseMyData`), SA-SAMS
  exports, `PRIVACY.md` retention/DSR/residency, `tests/dsr.test.ts`
  coverage.
- Video launch layer: real YouTube-backed player, Google Meet + Jitsi
  fallback.
- Post-launch: Sentry + uptime monitoring, Playwright e2e.

Pilot guardrails: enrolment is admin-provisioned and capped; payments
are handled outside the app; a DSR/wipe runbook is in
`docs/PILOT-RUNBOOK.md`.

- Live AI quiz needs a `GEMINI_API_KEY` functions secret - the client calls
  the `generateQuiz` callable; without it the tutor serves bundled fallback
  questions.

## Images & media (performance policy)

Every image must be served optimised — this keeps hosting egress and mobile data low:

1. **Cloudinary:** wrap the URL in `cloudinaryImage(url, width)` from `src/lib/image.ts`.
   It injects `f_auto,q_auto,w_<width>,c_limit` (AVIF/WebP, right size, never upscaled).
   Pick the width to match the rendered slot (~2x for small logos/avatars, 1x for
   full-bleed backgrounds). Don't hard-code untransformed Cloudinary URLs in JSX.
2. **Favicons/social cards:** request fixed transforms directly in `index.html`.
   The favicon and apple-touch-icon use the brand logo (`f_png,w_64` and
   `f_png,w_180` of `Triple_4_Curriculum_latest_logo_variant4_hjviza.png`); the
   WhatsApp/social share card uses the home-page hero collage
   (`T4C_hero_image.png`) at 1200x630 (`f_jpg,q_auto,w_1200,h_630,c_fill`).
3. **Other CDNs:** Unsplash (`auto=format&fit=crop&w=…&q=…`) and YouTube thumbnails
   (`i.ytimg.com`) are already optimised — leave as-is.
4. **Attributes:** every `<img>` needs `loading="lazy" decoding="async"`, except the
   above-the-fold hero which uses `loading="eager" fetchPriority="high"`.
5. **Never commit image binaries** to the repo — host them on Cloudinary and reference them.

## Payments (PayFast and EFT)

- **Checkout:** onboarding (learner, tuition) calls `createPayfastCheckout`, which
  computes the amount server-side from the selected phase (Foundation R1 500,
  Intermediate R2 500, Senior R3 500, FET R4 500 monthly; annual = 12 months)
  and returns a signed PayFast form that the browser POSTs to PayFast. Card,
  Instant EFT, SnapScan and Mobicred are supported; T4C never sees card data.
- **Webhook:** `payfastWebhook` verifies the MD5 signature (with passphrase),
  matches the amount to the pending `payments/{m_payment_id}` doc, calls
  PayFast's server-to-server validation endpoint, then marks
  `students/{uid}.payment.status = "paid"` and writes an audit log.
- **Setup:** `firebase functions:secrets:set PAYFAST_MERCHANT_ID` /
  `PAYFAST_MERCHANT_KEY` / `PAYFAST_PASSPHRASE`, set the notify URL in the
  PayFast dashboard, and add `PAYFAST_SANDBOX=true` to `functions/.env` while
  testing against sandbox credentials.

- **EFT alternative:** learners can choose `paymentMethod: "eft"` at onboarding.
  `src/lib/eft.ts` holds the first-party FNB remittance details (no third-party
  script). The app generates a `T4C-…` reference from the uid, the learner uploads
  proof of payment to Firebase Storage, and the registration stays
  `invoice_pending`. Staff verify the deposit in `/admin/approvals` → **Verify EFT**,
  which calls the staff-only `verifyEftPayment` Cloud Function. That function is
  the only client-reachable way to set `payment.status = "paid"`; Firestore rules
  block clients from setting it themselves. Every verification writes an
  `audit_logs` entry. **Confirm the FNB account is activated before publishing.**

## Deploy checklist (before open enrolment)

> **⚠️ Deploy via GitHub Actions only (push to `main`).** A production build
> requires the `VITE_FIREBASE_*` env vars; CI injects them from repo secrets.
> Building/deploying from a machine without a populated `.env` used to ship a
> bundle with `apiKey: undefined`, which crashed the live site to a blank page
> (`auth/invalid-api-key`). The build now **refuses to run** without
> `VITE_FIREBASE_API_KEY` for exactly this reason. If you must deploy locally,
> create `.env` first (see step 1) and use `firebase deploy --only hosting`.

0. Confirm pilot guardrails still in place: capped cohort, manual
   provisioning, `docs/PILOT-RUNBOOK.md` current.

1. **App Check:** set `VITE_RECAPTCHA_SITE_KEY`, enable App Check enforcement
   in Firebase Console (Auth/Firestore/Storage/Functions), verify debug tokens
   only in dev.
2. **Custom claims migration:** run `setCustomRole` for every staff account;
   confirm rules use claims only (no profile-doc role reads) via
   `bun run test:rules`.
3. **Secrets:** `GEMINI_API_KEY`, `RESEND_API_KEY`, `YT_OAUTH_*`,
   `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY` + `PAYFAST_PASSPHRASE` in
   Secret Manager — never in `.env` / the bundle. PayFast checkout requires all
   three; set the PayFast dashboard **notify URL** to
   `https://us-central1-triple4curriculum.cloudfunctions.net/payfastWebhook`.
4. **Indexes:** `firebase deploy --only firestore:indexes` (paged + DSR/retention
   queries), then `firebase deploy --only firestore:rules,storage,functions,hosting`.
5. **Verify:** seed in staging, run `bun run test`, `bun run lint`,
   `firebase emulators` retention sweep dry-run, one SA-SAMS test-env import,
   and a DSR export/erase round-trip with `privacy@triple4c.com` SLA on the rota.
6. Still roadmap: Sentry + uptime monitoring, Playwright e2e.
