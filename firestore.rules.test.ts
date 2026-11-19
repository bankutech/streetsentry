/**
 * StreetSentry Firestore Security Rules Verification Spec
 * Maps the "Dirty Dozen" adversarial payloads from security_spec.md
 * against the compiled rule constraints in firestore.rules.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
  rationale: string;
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Self-Assigned Admin Role',
    collectionPath: '/users/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Users cannot create profile with role="admin" unless bootstrapped admin.',
  },
  {
    id: 'DD-02',
    name: 'Shadow Ghost Field Injection',
    collectionPath: '/incidents/inc_ghost',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'data.keys().hasOnly([...]) rejects undocumented fields like isAdminApproved.',
  },
  {
    id: 'DD-03',
    name: 'Unverified Email Spoofing',
    collectionPath: '/incidents/inc_spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isVerifiedUser() mandates request.auth.token.email_verified == true.',
  },
  {
    id: 'DD-04',
    name: 'PII Blanket Read',
    collectionPath: '/users/victim_uid/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'Isolated PII subcollection allows get only when isOwner(userId) || isAdmin().',
  },
  {
    id: 'DD-05',
    name: 'Identity Spoofing on Incident',
    collectionPath: '/incidents/inc_impersonate',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'incoming().reporterUid must strictly equal request.auth.uid.',
  },
  {
    id: 'DD-06',
    name: 'Citizen State Shortcutting (Create)',
    collectionPath: '/incidents/inc_preverified',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Non-admin create enforces verificationStatus == "pending" and resolutionStatus == "open".',
  },
  {
    id: 'DD-07',
    name: 'Citizen State Shortcutting (Update)',
    collectionPath: '/incidents/inc_owned',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'Citizen updates are constrained via affectedKeys().hasOnly(["description","roadName","ward","updatedAt"]).',
  },
  {
    id: 'DD-08',
    name: 'Terminal State Mutation',
    collectionPath: '/incidents/inc_resolved',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'Non-admin updates fail when existing().resolutionStatus == "resolved".',
  },
  {
    id: 'DD-09',
    name: 'Path ID Poisoning',
    collectionPath: '/incidents/bad..id/../../',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidId() restricts IDs to ^[a-zA-Z0-9_\\-]+$ and <= 128 chars.',
  },
  {
    id: 'DD-10',
    name: 'Coordinate / Metric Value Poisoning',
    collectionPath: '/incidents/inc_badcoords',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'latitude [-90,90], longitude [-180,180], severity [1,5], confidence [0,1] bounds enforced.',
  },
  {
    id: 'DD-11',
    name: 'Timestamp Forgery',
    collectionPath: '/incidents/inc_backdated',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'createdAt and updatedAt must strictly equal request.time.',
  },
  {
    id: 'DD-12',
    name: 'Orphaned History Entry',
    collectionPath: '/incidents/missing_parent/history/h1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Master Gate exists(/databases/$(database)/documents/incidents/$(incidentId)) blocks orphaned writes.',
  },
];
