# Admin access — tiers, granting, and removal

Access is **claim-based**, never email-based. Firebase Auth custom claims
are verified server-side by Firestore/Storage rules and Cloud Functions;
the browser cannot forge them, and they can be granted/revoked per person
instantly. Email allowlists in client code would be readable by anyone
and, if only checked in the UI, pure decoration.

## Tiers

| Tier | Claims | Who | Can |
|---|---|---|---|
| Learner | `{ role: 'learner' }` | everyone who registers | learner surfaces only |
| Teacher | `{ role: 'teacher' }` | approved educators | `/teach/*`, staff writes |
| **Full admin** | `{ role: 'admin', admin: true }` | `admissions@triple4c.com`, `info@triple4c.com`, `support@triple4c.com`, `beauck26@gmail.com`, `triple4curriculum@gmail.com`, `happyhunterdigital@gmail.com` | everything in `/admin`, **including deleting teachers/students (reason mandatory)** and granting roles |
| **View-only admin** | `{ role: 'admin', admin: true, viewOnly: true }` | `circlebackk22@gmail.com` | read everything in `/admin`; **cannot** approve, edit, export, grant roles, or delete |

Enforcement is layered and must agree:

- `src/lib/claims.ts` — UI tier (`adminViewOnly`)
- `firestore.rules` — `isFullAdmin()` / `isWriteStaff()` guard every write/delete; `isAdmin()`/`isStaff()` are reads only
- `storage.rules` — certificate writes are full-admin only
- `functions/src/index.ts` — `requireFullAdmin()` on `setCustomRole`,
  `removeTeacher`, `removeStudent`; `requireStaff()` rejects view-only admins

## Granting / changing tiers

Accounts must already exist in Firebase Auth (register at
`/onboarding` first). Then, either:

- Actions > **Bootstrap admins** (`bootstrap-admins.yml`, dry-run default)
  — sets both tiers, demotes any other admin-claim holder to view-only,
  and deletes legacy `*@triple4c.demo` accounts; or
- Actions > **Grant or revoke staff role** (`grant-role.yml`) with
  `role=admin` (full), `role=admin-viewer` (view-only), `teacher`, or
  `learner` (revoke).

`scripts/set-claims.mjs` syncs claims from `users/{uid}.role` docs for
bulk repairs — it **preserves** `viewOnly`, so a sync can never silently
promote a viewer to full admin.

After any grant, the person must sign out/in (or wait for token refresh).

## Deleting teachers and students (full admin only)

Both removals require, in the UI **and** again in the callable:

1. a reason **category**,
2. at least **20 characters** of explanation (kept in `audit_logs`), and
3. typing `REMOVE` to confirm.

- **Teacher** (`/admin/users` → Remove on a lecturer): revokes the teacher
  claim, disables sign-in, deletes `teachers/{uid}`, archives
  `users/{uid}` as `status:'removed'`. Enforced by `removeTeacher`.
- **Student** (`/admin/users` → Remove on a learner): for test/demo/
  duplicate/erroneous accounts. Disables sign-in, deletes
  `students/{uid}`, archives `users/{uid}`. Enforced by `removeStudent`.

Neither action can target the caller's own account or an admin's.
Removal is not reversible from the app; restore in the Firebase Console
if ever needed.

## Rollout order for a tier change

1. Push code (hosting + functions + storage rules deploy automatically;
   Firestore rules deploy on a manual `deploy.yml` run).
2. Ensure the target accounts exist in Firebase Auth.
3. Run **Bootstrap admins** with `dry_run=true`, read the plan.
4. Deploy Firestore rules (manual `deploy.yml` run) — safe before the
   bootstrap because existing admins have no `viewOnly` claim yet and
   remain full until demoted.
5. Run **Bootstrap admins** with `dry_run=false`.
6. Ask each admin to sign out/in and verify: full admin sees edit/delete
   controls; view-only admins see the "View-only admin access" notices
   and no action buttons.
