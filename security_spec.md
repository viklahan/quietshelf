# Quiet Shelf Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Authenticated & Verified Writes Only**: No unauthenticated or unverified-email client may create, update, or delete any Firestore document.
2. **Actor Identity Binding**: Every `api_events/{eventId}` document MUST set `actorUid == request.auth.uid`. Every `service_stats/{serviceId}` write MUST set `lastActorUid == request.auth.uid`.
3. **Immutability of Audit Logs**: `api_events/{eventId}` documents are append-only (`update` and `delete` are denied for non-admins; `createdAt == request.time` strictly enforced on create).
4. **Admin Isolation for Cross-User Analytics**: Only verified admins (`viklahan@gmail.com` with `email_verified == true`, or UIDs in `/admins/{uid}`) may list or read all users' `api_events`. Standard verified users may only read/list their own `api_events` where `resource.data.actorUid == request.auth.uid`.
5. **Bounded Monotonic Service Rollups**: `service_stats/{serviceId}` updates may only modify `['totalCalls', 'errorCalls', 'totalDurationMs', 'lastActorUid', 'updatedAt']`, `service` is immutable and must match `serviceId`, and counters must be non-negative bounded integers that never decrease (unless admin).
6. **Zero Privilege Escalation**: Clients cannot create, update, or delete `/admins/{adminUid}` documents.
7. **Strict Path & Payload Bounds**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), every string has explicit `.size()` bounds, and every write enforces exact allowed keys via `hasAll` + `hasOnly`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Fail with PERMISSION_DENIED)

1. **Unauthenticated Event Injection**: `create` on `/api_events/evt_1` with `request.auth == null`.
2. **Unverified Email Spoof**: `create` on `/api_events/evt_2` with `email_verified: false` (even if email matches `viklahan@gmail.com`).
3. **Identity Spoofing**: `create` on `/api_events/evt_3` with `actorUid: "victim_uid"` while signed in as `"attacker_uid"`.
4. **Shadow Field Injection**: `create` on `/api_events/evt_4` including extra field `{ isAdmin: true }`.
5. **Client Timestamp Tampering**: `create` on `/api_events/evt_5` with backdated `createdAt` (`!= request.time`).
6. **Oversized Endpoint String (Denial of Wallet)**: `create` on `/api_events/evt_6` with 500-char `endpoint`.
7. **Invalid Service Enum**: `create` on `/api_events/evt_7` with `service: "arbitrary_drop_table"`.
8. **Out-of-Bounds Latency / Status**: `create` on `/api_events/evt_8` with `statusCode: 9999` or `durationMs: -50`.
9. **Path ID Poisoning**: `create` on `/api_events/bad..id!@#` with invalid characters.
10. **Cross-User Event Scraping (`list` / `get`)**: Non-admin authenticated user attempting `get` or `list` on `/api_events` without scoping to `actorUid == request.auth.uid`.
11. **Service Stat Counter Tampering / Negative Rollback**: Non-admin attempting `update` on `/service_stats/format` lowering `totalCalls` from `10` to `0` or altering `service` field.
12. **Self-Promoted Admin Write**: Standard user attempting `create` on `/admins/{ownUid}` with `{ role: "admin" }`.
