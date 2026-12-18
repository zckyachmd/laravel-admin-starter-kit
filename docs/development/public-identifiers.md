# Public identifiers

Use an opaque identifier for a record that other systems or users need to
address. Do not turn every table into a UUID table. In this document **public**
means visible at the API, web, or integration boundary, not accessible without
authentication.

| Record or capability | Default |
| --- | --- |
| Users and Teams | Internal integer primary key / foreign keys; unique, immutable UUIDv7 in `public_id`; UUIDv7 only as JSON `id`, route key, filter reference, or related entity ID. |
| Existing exports, recovery approval records, notifications | Keep their existing UUID identities and access rules. A recovery approval ID is an authenticated record locator, not proof. |
| Roles, access-request records, append-only activity/audit records | Do not re-key this cutover. Keep scoped IDs as-is. Add a public UUID only if a new external link or integration actually needs one. Existing references inside those records that identify a user/team use the corresponding public ID at the boundary. |
| New approval records such as ownership transfer | Use UUIDv7 as the locator; bind the decision to the intended account, timeliness, current team and state. Do not infer consent from possession of the ID. |
| Invitation, email verification, password recovery, bearer/share links | Retain framework-managed secrets or use cryptographically random tokens with scoped purpose, expiration and single use where applicable. Store a verifier/digest for custom flows, not a plaintext secret. Never make a UUID itself an authorization token. |

## Engineering contract

- Generate IDs server-side using Laravel's UUIDv7 implementation. Clients
  never provide a replacement for an entity's ID. Persist a unique, non-null
  UUID column where supported and don't regenerate a value during update,
  backfill retry or record access. Keep primary/foreign key types unchanged.
- Use canonical lowercase, hyphenated UUIDv7 at the boundary. The OpenAPI
  schema describes the format and the generated client treats IDs as strings.
  Parse once at genuine boundaries; do not coerce to numbers internally in
  the browser. Team and user IDs are logically distinct even though both use
  the same format. Unavailable related records use documented null/omission,
  never a numeric fallback.
- Use one public identifier per entity in customer-facing JSON. Keep raw
  integer IDs in internal relations, transactions, and permission evaluation.
  Apply the same public type to routes, filter inputs, session data,
  `X-Expected-Account`, navigation, DTOs, frontend cache keys and realtime
  payloads that carry entity IDs. Keep opaque session-scoped handles opaque.
  Do not embed names, emails or permission state in the ID.
- Authenticate and verify operation permission, then resolve the target in
  its allowed scope. A valid UUID grants nothing. Do not disclose target
  existence to actors who cannot access it. Apply normal rate limits and
  retain actor/team auditability. A known ID must still fail closed when
  membership, permission or export ownership does not match.
- UUIDv7 embeds time. It is not an authoritative creation timestamp and must
  not replace `created_at` or a cursor's stable ordering. If revealing the time
  component would be a privacy problem, use a separate random public locator
  (such as UUIDv4) and document the exception. See [RFC 9562 §5.7 and §8](https://www.rfc-editor.org/rfc/rfc9562.html#section-5.7).

## Cutover plan for existing Users and Teams

1. **Inventory.** Review every path, filter, writable DTO, session and
   expected-account reference, realtime channel/payload, generated client,
   stored URL/preference, and background job. Separate internal keys from
   external values. Roles and historical event storage are not re-keyed.
2. **Additive storage migration.** Add an indexed nullable column, backfill
   existing records in bounded batches without touching existing UUIDs, then
   require non-null. New records generate UUIDs on creation; verify seed,
   installer and any bulk insert paths. Compare counts and relations before
   and after on isolated PostgreSQL and SQLite fixtures.
3. **One dev contract cutover.** Move application API, generated web client,
   Nginx/local route classifier, and service-worker document routing together.
   Do not publish a compatibility endpoint accepting numeric IDs. Normal
   internal reading of previously queued, trusted export filters may remain
   until old records expire; never expose that path to new public input.
4. **Acceptance before release.** Test real HTTP session, Users list/detail,
   team selection/roster, revoked/cross-team access, roles, security
   assistance, export ownership, notification/realtime and audit history.
   Verify numeric routes do not resolve, lookup never changes internal
   relationships, UUIDs survive reload/backfill, and locale/theme are
   unaffected. Run PHP suite, frontend typecheck/build, generated schema
   check, and focused browser tests including refresh/direct URLs.
5. **Local deploy and recovery.** Verify the migration target and retain
   the previous release/configuration before applying the additive schema.
   Restart/refresh API, workers, realtime and web as a compatible set, then
   verify live health and client behavior. If rollback becomes necessary,
   keep the UUIDs/backfill state; do not drop them casually or reset the DB.
   Prefer a tested forward fix for data/schema issues. Any later cutover of
   a deployed instance with external clients needs its own compatibility
   plan and deployment approval.

A new feature passes review when it can identify which kind of ID it uses and
show one allowed case plus one denied case at its real entry point. No design
change or switch to UUIDs replaces the permission review.
