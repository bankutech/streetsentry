# StreetSentry Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Identity Integrity**: Every user-created `Incident`, `IncidentHistoryEntry`, `AuditLog`, and `UserPublicProfile` MUST bind its `reporterUid` / `actorUid` / `uid` to `request.auth.uid` and require `request.auth.token.email_verified == true`.
2. **No Self-Assigned Roles**: On `/users/{userId}` creation, `role` MUST be `'citizen'`. Only an existing admin (`isAdmin()`) can modify `role` or create `/admins/{userId}` grants.
3. **PII Isolation**: User email addresses are stored exclusively in `/users/{userId}/private/info`, never in `/users/{userId}` or `/incidents/{incidentId}`. Only the owner or an admin can read `/users/{userId}/private/info`.
4. **Citizen State Protection**: Citizens cannot create incidents with `verificationStatus == 'verified'` or `resolutionStatus == 'resolved'` unless they are admins, and citizens cannot transition `verificationStatus` or `resolutionStatus` on updates.
5. **Terminal State Locking**: Once an incident reaches `resolutionStatus == 'resolved'`, non-admin updates are strictly rejected.
6. **Master Gate & Immutability**: Subcollection `/incidents/{incidentId}/history/{historyId}` requires parent `/incidents/{incidentId}` to exist, binds `incidentId`, and prohibits `update` or `delete`. `/auditLogs` prohibits `update` or `delete`.
7. **Temporal & Volumetric Integrity**: All `createdAt` / `updatedAt` timestamps must equal `request.time`. All IDs match `^[a-zA-Z0-9_\-]+$` with length $\le 128$, and every string/number has explicit bounds (`latitude` in `[-90, 90]`, `longitude` in `[-180, 180]`, `severity` in `[1, 5]`, `confidence` in `[0, 1]`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Assigned Admin Role**: `POST /users/u1` with `{ uid: 'u1', displayName: 'Attacker', role: 'admin', ... }` -> `PERMISSION_DENIED`.
2. **Shadow Ghost Field Injection**: `POST /incidents/inc1` with extra key `isAdminApproved: true` -> `PERMISSION_DENIED` (`keys().hasOnly(...)` blocks it).
3. **Unverified Email Spoofing**: Request with `email: 'sagnikmitra1302@gmail.com'` and `email_verified: false` -> `PERMISSION_DENIED`.
4. **PII Blanket Read**: Authenticated non-owner reads `/users/victimUid/private/info` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Incident**: `POST /incidents/inc2` where `reporterUid != request.auth.uid` -> `PERMISSION_DENIED`.
6. **Citizen State Shortcutting (Create)**: Non-admin creates incident with `verificationStatus: 'verified'` -> `PERMISSION_DENIED`.
7. **Citizen State Shortcutting (Update)**: Non-admin updates own incident to `verificationStatus: 'verified'` or `resolutionStatus: 'resolved'` -> `PERMISSION_DENIED`.
8. **Terminal State Mutation**: Operator tries to update an incident whose `resolutionStatus == 'resolved'` -> `PERMISSION_DENIED`.
9. **Path ID Poisoning**: Document ID contains `/`, spaces, or 1.5KB junk string -> `PERMISSION_DENIED` (`isValidId()`).
10. **Coordinate / Metric Value Poisoning**: `latitude: 145.0` or `confidence: 1.9` or `severity: 99` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: `createdAt` set to a past client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
12. **Orphaned History Entry**: Creating `/incidents/nonexistent/history/h1` when parent does not exist -> `PERMISSION_DENIED`.
