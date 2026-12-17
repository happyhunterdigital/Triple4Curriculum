import { getIdTokenResult, type User } from 'firebase/auth';
import type { UserRole } from '../types';
import { adminTierFromClaims, type AdminTier } from './adminTiers';

/**
 * Role resolution from Firebase Auth custom claims.
 *
 * Custom claims are the single source of truth for authorisation. Firestore
 * rules already read `request.auth.token.role` / `token.admin`; the client must
 * do the same so the UI can never show privileges the backend will not grant.
 *
 * Claim values written by the `setCustomRole` function:
 *   { role: 'learner' | 'teacher' | 'admin' }
 * `admin: true` is also honoured for backwards compatibility with the
 * bootstrap/migration script.
 */
export function roleFromClaims(claims: Record<string, unknown> | undefined): UserRole {
  if (!claims) return 'student';
  if (claims.admin === true) return 'admin';
  const role = claims.role;
  if (role === 'admin') return 'admin';
  if (role === 'teacher' || role === 'lecturer') return 'lecturer';
  return 'student';
}

/**
 * Admin tiers, encoded in claims:
 *   full admin  { role: 'admin', admin: true }                  — approves, edits, deletes (with reason)
 *   view admin  { role: 'admin', admin: true, viewOnly: true }  — read-only /admin access
 * Both tiers resolve to the 'admin' app role (so /admin routes open); only
 * the full tier may mutate. Firestore rules + Cloud Functions enforce the
 * same split server-side — this helper only drives what the UI offers.
 */
export function adminViewOnlyFromClaims(claims: Record<string, unknown> | undefined): boolean {
  if (!claims) return false;
  const isAdmin = claims.admin === true || claims.role === 'admin';
  return isAdmin && claims.viewOnly === true;
}

/** Read the admin tier from the caller's ID token. Fails closed (view-only). */
export async function resolveAdminViewOnly(user: User, forceRefresh = false): Promise<boolean> {
  try {
    const token = await getIdTokenResult(user, forceRefresh);
    return adminViewOnlyFromClaims(token.claims as Record<string, unknown>);
  } catch {
    return true;
  }
}

/** Read the admin title (owner/principal/head/admin) from the caller's ID token.
 *  Fails closed to the request-only 'admin' tier. */
export async function resolveAdminTier(user: User, forceRefresh = false): Promise<AdminTier> {
  try {
    const token = await getIdTokenResult(user, forceRefresh);
    return adminTierFromClaims(token.claims as Record<string, unknown>);
  } catch {
    return 'admin';
  }
}

/**
 * Read the current user's role from their ID token.
 * Pass `forceRefresh` after a role change so the new claim is picked up
 * without waiting for the token's natural one-hour refresh.
 */
export async function resolveClaimRole(user: User, forceRefresh = false): Promise<UserRole> {
  try {
    const token = await getIdTokenResult(user, forceRefresh);
    return roleFromClaims(token.claims as Record<string, unknown>);
  } catch {
    // Fail closed: an unreadable token must never yield elevated UI.
    return 'student';
  }
}
