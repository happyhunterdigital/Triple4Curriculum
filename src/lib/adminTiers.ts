/**
 * Admin authority model for T4C.
 *
 *   owner      - all documents (1-7), the only tier that may download originals
 *   head       - Head of admin: tiers 3-7
 *   principal  - Principal: tiers 4-7
 *   admin      - everything else: no document tier by default; may only VIEW
 *                after the owner approves an access request, never download
 *
 * Titles live in the `adminTier` custom claim. Rules, the signed-link callable
 * and the UI all derive from the same mapping. Pure module: unit-testable.
 */

export type AdminTier = 'owner' | 'principal' | 'head' | 'admin';

export type DocumentTier = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const ADMIN_TIER_LABELS: Record<AdminTier, string> = {
  owner: 'Owner',
  head: 'Head of admin',
  principal: 'Principal',
  admin: 'Admin',
};

export const DOCUMENT_TIER_LABELS: Record<DocumentTier, string> = {
  1: 'Identity & safeguarding',
  2: 'Staff vetting & HR',
  3: 'Financial',
  4: 'Legal & consent',
  5: 'Academic records',
  6: 'Staff & operations',
  7: 'Public & institutional',
};

/** Lowest document tier each title may read. `null` = none without a request. */
const READ_FLOOR: Record<AdminTier, DocumentTier | null> = {
  owner: 1,
  head: 3,
  principal: 4,
  admin: null,
};

/** Resolve the admin title from custom claims (backwards compatible).
 *  Old full admins default to owner-equivalent until claims are reissued;
 *  old view-only admins default to the request-only 'admin'. */
export function adminTierFromClaims(claims: Record<string, unknown> | undefined): AdminTier {
  if (!claims) return 'admin';
  const isAdmin = claims.admin === true || claims.role === 'admin';
  if (!isAdmin) return 'admin';
  const t = claims.adminTier;
  if (t === 'owner' || t === 'principal' || t === 'head' || t === 'admin') return t;
  return claims.viewOnly === true ? 'admin' : 'owner';
}

/** May this title read a document of that tier? */
export function canReadDocumentTier(title: AdminTier, tier: DocumentTier): boolean {
  const floor = READ_FLOOR[title];
  return floor !== null && tier >= floor;
}

/** Only the owner may download originals; every other title views in-app. */
export function canDownloadDocumentTier(title: AdminTier): boolean {
  return title === 'owner';
}

/** Tier of an uploaded learner document, by kind. */
export function learnerDocumentTier(kind: string): DocumentTier {
  if (kind === 'academic') return 5;
  return 3; // scholarship / eft / other payment documents
}

/** Tier of an educator-application document section. */
export function teacherDocumentTier(section: string): DocumentTier {
  if (section === 'qualifications' || section === 'professional') return 2;
  return 1; // identity, address, background clearance
}
