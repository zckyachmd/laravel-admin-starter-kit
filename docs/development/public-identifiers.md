# Portal identifiers and UUIDv7 primary keys

Users and Teams have one identifier each: `users.id` and `teams.id` are
server-generated, immutable UUIDv7 primary keys. Persist them as UUID values
where the database supports the type. A canonical lowercase UUIDv7 string is
used at the web and API boundary. There is no second `public_id` on these
records after migration and no supported numeric alias.

## Which format belongs where?

| Record | Identifier |
| --- | --- |
| Users, Teams, and future entities with an approved similar need | UUIDv7 primary key. Reference it with the same type in foreign keys, indexes, and payloads. |
| Internal roles, access request records, audit event primary keys | Keep their own key types. A user/team reference within one of these records is UUIDv7; the record itself has not changed key format. |
| Authority-bearing links and credentials | Keep separate, scoped, expiring random secrets or framework mechanisms. A UUID identifies a record; it does not authorize actions. |
| Mixed polymorphic references | Store the identifier with its type discriminator. Map User/Team references as UUIDs; preserve other entity references according to their type. Do not cast mixed IDs to number. |

Generate UUIDs via the framework. Do not accept caller-selected primary keys.
UUIDv7 contains time and is roughly time-ordered, not a globally monotonic
sequence, an authoritative creation timestamp or a source of permissions.
For independent inserts by API replicas and workers it avoids any need to
assign a unique Snowflake worker ID. Database replication and safe primary
failover are separate requirements. See [RFC 9562 §5.7 and §8](https://www.rfc-editor.org/rfc/rfc9562.html#section-5.7).

## Boundaries

Keep the same UUID through API path, JSON `id` and related user/team fields,
team selection, frontend cache, notification channels with entity IDs,
`X-Expected-Account`, and role/membership scope. The generated frontend client
uses strings. Contextual non-ID values such as Application scope are explicit,
not fake IDs such as `0`. Authorize the operation and scope the target lookup;
knowledge of an ID is never a grant. Audit should preserve a historical event
when it can no longer display a related identity.

## Existing data cutover

1. Account for each foreign key, Spatie pivot, polymorphic record, session,
   stored team preference, credential binding, pending job and serialized
   reference. Treat optional modules and a Teams-off installation separately.
2. In a disposable copy, generate a one-to-one map of old integer IDs
   to UUIDv7; rewrite both parent and child references by that map. Validate
   row counts, required/unique constraints, index shapes, no orphans and
   stable identifiers. Replace primary/foreign key constraints and remove
   transitional identity columns from the resulting Users and Teams tables.
   Do not use `migrate:fresh` on existing data.
3. Rehearse the exact migration in PostgreSQL before considering a dev cutover;
   also test SQLite support. Do not call another database driver supported
   for an in-place upgrade until its conversion and recovery have been
   exercised. Take a tested backup and define a restore point before an
   approved cutover in an environment with data.
4. Stop or drain legacy jobs and write traffic during the key swap. Deploy
   API, service worker, gateway and web in sync. Plan relogin for old sessions
   and stale team preferences; never reinterpret a numeric identity as
   another account. Validate passkeys/TOTP with existing credential state,
   not only freshly enrolled accounts.
5. Run the full PHP/web checks and focused browser tests. Verify login,
   permissions across teams, detail links, team switch, audit/inbox and
   export. Confirm separately when implemented, merged locally, running in
   Docker dev, or deployed. Rollback must restore compatible code and data
   together; do not drop/re-generate UUIDs on a running installation.

### Review checklist

- Storage, generated types and runtime payloads agree on UUID and nullability.
- ID generation works in factories, seeding, installer and direct writes.
- Nested routes and record references honor ownership, permission and scope.
- Reversible migration verified on backed-up test data before any live cutover.
