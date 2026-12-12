# Billing Report — triple4curriculum (Google Cloud / Firebase)

*Compiled 12 December 2026 from billing screenshots + codebase inventory.
Companion to docs/ADMIN-ACCESS.md.*

## Executive summary

- The Google Cloud billing account **“My Billing Account 2”**
  (`017EAF-139AC9-673D40`) is **past due**: outstanding balance **$21.84**,
  because the payment method on file is invalid/expired (“There are issues
  with your payments account”). Last successful payment: **1 Nov, $5.92**
  (monthly charge).
- This is **not a spending spike**. Account-wide cost for 1–12 Dec was
  **$1.85** (gross $4.56 − savings $2.71), forecast ≈ **$8.20/month**, trend
  **down 74%**. The $21.84 balance accumulated since 1 Nov across **all
  projects sharing this billing account** (FinOps shows “Happy Hunter
  Systems” as the top project at $1.26 of December’s $1.85).
- Payment threshold is $100 ($78.16 still available) — the account failed
  on *collectability*, not on hitting the threshold.
- Consequence: Google suspends paid execution. **All 23 Cloud Functions
  return 500/503** and **deploys fail to read Secret Manager**
  (“This API method requires billing to be enabled”). Firestore, Auth and
  Hosting reads/writes from the app keep working, as do Admin SDK calls
  from GitHub Actions.

## What the billing pays for in this project

The project runs on Firebase **Blaze** (pay-as-you-go). Google bills the
billing account for:

### Cloud Functions / Cloud Run (the suspended part)

23 functions scale-to-zero on Cloud Run (256 MB), billed per invocation +
CPU/memory time:

- **User-triggered callables (17):** `setCustomRole`, `removeTeacher`,
  `removeStudent`, `generateQuiz`, `completeLectureAndAwardXP`,
  `gradeSubmission`, `writeAudit`, `sendEmailNudge`, `createCertificate`,
  `createPayfastCheckout`, `verifyEftPayment`, `exportMyDataStrict`,
  `eraseMyData`, `sendAttendanceThanksNow`, `syncMeetRecordingsNow`,
  `attachRecording`, `sendWelcomeEmailNow`
- **HTTP webhook (1):** `payfastWebhook` (payments)
- **Scheduled (3):** `syncMeetRecordings` (every 6 hours, YouTube/Drive),
  `sendAttendanceThanks` (daily 18:00), `purgeExpired` (daily retention)
- **Event triggers (2):** `onLearnerWelcome`, `onTeacherWelcome`
  (Firestore-created welcome emails, via Eventarc/PubSub)

### Other metered services

- **Firestore** beyond free tier: reads (admin screens load up to 500-doc
  collections), writes, stored data, egress
- **Cloud Storage:** registration documents, avatars, submissions
  (storage + operations + egress)
- **Firebase Hosting:** egress beyond free quota
- **Secret Manager:** PayFast keys, Gemini key, Resend key, YouTube OAuth
  secrets (access operations)
- **Cloud Build + Artifact Registry:** every `firebase deploy --only
  functions` rebuilds all ~23 services — frequent full deploys are a real
  cost line (Dec 9–12 had many)
- **Gemini API usage** behind `generateQuiz`/authoring AI is billed
  through **AI Studio prepaid credits — a separate wallet, currently
  $0.00** (see screenshot). The app degrades to canned quiz questions
  when Gemini is unavailable.

Not billed by Google: Resend email sending (billed by Resend), PayFast
fees (billed by PayFast), GitHub Actions minutes (GitHub).

## Why the balance reached $21.84

1. **Shared account:** this billing account covers multiple projects
   (e.g. Happy Hunter Systems). The $21.84 is the account-wide balance,
   not triple4curriculum alone.
2. **Accumulation since 1 Nov:** last payment $5.92 on 1 Nov; roughly six
   weeks of small charges accrued while the underlying card was failing.
3. **December itself is cheap:** $1.85 (1–12 Dec) account-wide. Triple4C’s
   share is a fraction of that. The trajectory is down, not up.

Exact per-service/per-project split needs **Billing → Cost breakdown**
(filter: project `triple4curriculum`, last 30 days, group by SKU) — the
API cannot provide it without a BigQuery billing export.

## Impact while past due

| Working | Broken until billing is fixed |
|---|---|
| Website, onboarding, dashboards, CRM, approvals (Firestore-direct writes) | All 23 Cloud Functions (500/503, empty bodies, no CORS headers) |
| Teacher/learner removals via Actions script | In-app removals, PayFast checkout, EFT verify, email reminders, welcome emails |
| Teacher role grants via Actions workflow | `setCustomRole` from the app, XP/grading callables, recording sync |
| Firestore/Auth Admin APIs from CI | Function deploys (Secret Manager access denied) |

## Fix

1. Billing console → **Payment overview** → fix/replace the payment
   method → **Make a payment** ($21.84).
2. Tell engineering → re-run the Deploy workflow (functions redeploy +
   secrets readable again) and re-test endpoints.
3. Separately, fund **AI Studio prepaid credits** if live Gemini quiz
   generation is wanted (currently $0.00; canned fallback covers it).

## Cost controls recommended

- **Budget alert:** Billing → Budgets & caps → $10/month budget on this
  account with 50% / 90% / 100% notifications, so a declined card is
  caught before suspension.
- **Deploy discipline:** full functions deploys rebuild ~23 services in
  Cloud Build; prefer hosting-only pushes and targeted
  `--only functions:<name>` deploys for hotfixes.
- **Already in place:** quiz generation quota (20/day/user, server-side),
  admin read caps (500 docs), scale-to-zero everywhere (no min instances).
- **Review scheduled work** (`syncMeetRecordings` every 6h, daily
  attendance thanks) — disable any that are not yet needed.
