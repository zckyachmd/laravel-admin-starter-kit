# Activity, audit trail, and technical logs

These are separate read models, with separate permissions and retention:

| Stream | Question | Example |
| --- | --- | --- |
| Activity | Who did what, where, and with what result? | An operator exported the Users directory. |
| Audit trail | Which record changed, and what were its previous and new values? | A user moved from active to disabled. |
| Technical logs and telemetry | Why did a request, client, or job fail? | An API request returned 500; the logs show its safe error code and request ID. |

One Spatie Activitylog dependency powers two physical tables. Activity uses
the default model and `activity_log`; Audit Trail uses the dedicated
`App\Models\AuditLog` model and `audit_log`. The shared audit writer
`App\Platform\Activity\SettingsAudit` writes through Spatie without changing
the global activity model or configuring automatic observers.

The Users CSV export records that an export was prepared, not that the
client finished downloading it. No filters or rows are recorded. Portal
Settings and the account-wide Web Push preference record allowlisted boolean
before/after values in their business transaction. An audit write failure
rolls back the change; an unchanged value creates no row. Other per-case
audit sources remain authoritative and are not rewritten.

Activity is not a copy of every HTTP request. Record meaningful actions such
as exports, imports, and security-sensitive operations, with an actor, stable
module/action key, outcome, timestamp, and an optional server request ID.
Do not confuse this ID with the business foreign key
`portal_access_request_audits.request_id`. A
business change can produce an activity row in the read model from its audit
record rather than two source-of-truth writes. Use stable event keys, not frontend inference from URLs or SQL fields.
The initial list endpoints cap results at 50; add cursor pagination and
filters before expanding to a full history browser.

## Portal module visits

The signed-in workspace sends one best-effort background event on entering
Dashboard, Users, Account, Settings, Diagnostics, or Help. Visiting Activity
itself, background API calls, and edits to locale, theme, query, or hash do
not count as visits. The backend accepts only a known module key, verifies
the applicable module permissions, and obtains the actor and request ID
from the current request. One actor and module are recorded at most once
per five-minute window in normal operation (using the shared application
cache). Cache resets or separate cache instances can permit repeats; cache
or write failures may lose a visit. The browser does not replay offline
visits or interrupt navigation when reporting fails.

The Activity page reads a redacted list: actor ID, timestamp, action, and
module for visit rows. The [filter and actor-name contract](activity-filters.md)
allows the current display name only with the additional `users.read`
permission. No request identifiers, URL, query, IP, session,
or client fingerprint are exposed there. This shows that a permitted
workspace page was opened, not which records were viewed or how long the
user spent there. The feed follows the existing Portal Admin scope,
not a team-specific usage report. Configure restricted access and retention
before production analytics. The technical logs and per-case Audit Trail
are not fed by this visit endpoint.

Keep the existing `/api/v1/activity` summary behind its read capability. The new
`/api/v1/audit-trail` requires the separate `audit.read` permission and
returns an allowlisted DTO. It is an Admin workflow for account-wide data,
not a team audit viewer. Run migrations and `sync:access` on an existing
installation to install the table and reconcile the new permission. Keep
per-stream retention operator-controlled; do not schedule blanket
`activitylog:clean` across both streams. React can share the table, filters, cursor controls,
and locale mapping; only the audit view needs a sanitized before/after detail.

Technical errors stay in local logs for later collection by ELK. Do not store
raw error bodies in the activity/audit tables. Correlate with request IDs where
available, without copying tokens, SQL bindings, payloads, or untrusted
browser strings. Do not enable a collector or OpenTelemetry as part of this
design.

For future usage dashboards, see the [Portal Analytics implementation plan](portal-analytics-plan.md).
Activity rows keep locale-independent event and module keys; EN/ID labels
and dates are rendered in Portal, not recorded as translated event text.

## Legacy ownership and cutover

| Former source | Current destination |
| --- | --- |
| `account_profile_audits` | New events in `activity_log`; old source retired without a backfill by explicit decision. |
| `user_status_audits` | `audit_log`; Activity and status history project these events without duplicate writes. |
| `user_import_audits` | Renamed to `user_import_runs` in migration 000048 and dropped in 000063. Migration 000060 removed the obsolete web `users.import` grant. The drop does not rewrite `audit_log`, accounts, or invitations. Recovery of retired batch rows requires a verified pre-drop backup. |
| `portal_role_definition_audits`, `portal_role_assignment_audits`, `user_role_audits` | `audit_log`, with separate definitions, assignment, and operator Admin-grant events. |
| `console_user_creation_audits`, `console_user_two_factor_reset_audits` | `audit_log`, without credentials or recovery codes. |
| `member_invitation_audits`, `portal_access_request_audits` | `audit_log`; invitation and access-request workflow tables and pending-request uniqueness stay intact. |
| `portal_settings_audits` | `audit_log`; automatic deletion only for an empty legacy source. |

Drain HTTP and CLI writers before applying migrations 000044–000049 and
deploying the new writers together. Copied records use the source table and
primary key as provenance. Cleanup verifies console creation values before
dropping the source. Other populated sources may remain as inactive archives
until their contents are independently reconciled. Forward-only drops
require a verified backup for full rollback; do not restore old code against
the new schema without a recovery plan. Technical telemetry and Laravel
queue storage are outside this consolidation.

### Upgrade to a dedicated Audit Trail table

Pause Instance Settings and Web Push preference writes (including old
instances) before the cutover. Migrations 000040–000041 create `audit_log`
and copy Web Push audit rows from `activity_log` and Instance Settings
history from `portal_settings_audits`. The source tables are not deleted or
rewritten. A source table and source ID pair prevents duplicate backfills.
The copy preserves actors, timestamps, available correlation IDs, and
allowlisted before/after values. Invalid historical rows abort the copy so
operators can investigate instead of silently skipping audit history.

After verifying counts per source and testing the read endpoint, deploy
the new writer and resume writes. Prefer a forward fix if there is a
problem: the rollback intentionally refuses to drop a non-empty audit
table. A code downgrade would not expose new entries written only to
`audit_log`; preserve them before any rollback decision. Apply an explicit
retention policy per table. Do not run a blanket Spatie cleanup over the
mixed historical rows still retained in `activity_log`.

### Retire empty Settings source tables

Migration 000042 checks both legacy tables before dropping either. Fresh
installs and upgraded installations with empty sources no longer have
`portal_settings` or `portal_settings_audits`. The migration leaves
`settings`, `audit_log`, and `activity_log` untouched. Rolling back 000042
restores only the original empty schemas.

If either source is populated, 000042 intentionally stops. Keep old writers
drained, reconcile every legacy setting against the 000031 mapping (including
`legacy-portal`), and compare historical audit values, actor, and timestamp
using backfill provenance. Archive the exact original data and verify that it
can be restored before any separately approved cleanup. Don't clear or
overwrite a source just to make the migration pass. Stop rollback at 000042;
rolling back earlier historical migrations is a separate operation.

If consolidating histories later, do one case at a time. Map original IDs
idempotently, verify counts and fields, retain transaction guarantees and
business uniqueness, and cut over every reader and writer before scheduling
any removal. Do not synthesize values that were never recorded. This
inventory is based on code and migrations, not inspection of live rows.

## Standard usage

| | Activity | Audit Trail |
| --- | --- | --- |
| Add a new case | Define a stable action key in `ActivityRecorder`, then call its explicit method when the action is meaningful. A module visit can use the authenticated, CSRF-protected visit endpoint. | Define one audited case and allowlisted fields in `SettingsAudit`, then call from the business transaction after validation and before commit. No generic browser write endpoint. Skip unchanged values. |
| Read using the signed-in client's generated OpenAPI types | `GET /api/v1/activity?kind=all\|actions\|visits` with `activity.read`. Display name requires `users.read` too. | `GET /api/v1/audit-trail` with `audit.read`. Show subject only when present and render before/after according to the case. This endpoint does not return display names. |
| Response | `{data, has_more}`, up to 50 latest rows for the selected filter; ISO 8601 UTC `occurred_at`. | Same envelope, bound and time format. Keep field/value DTOs case-specific. |

Both reads are private and non-cacheable, return 401 for no session and 403
for insufficient permission, and never expose the internal request ID or
raw properties. Render local event labels and dates at the UI boundary.
Treat `has_more` as a limit indicator, not a pagination cursor. The dedicated
Activity menu consumes the first endpoint; Audit Trail has an API but
does not yet have its own Portal screen.

The Audit Trail 200 response discriminates cases by the `event` key.
Settings and Web Push keep their existing boolean rows. Account and access
changes return only their specified IDs, flags, and permission counts.
Invitation, access request, console provisioning, and reset events use
their own small payloads instead of invented before/after values. A null
actor represents initial provisioning, acceptance, or previously unavailable
operator attribution (not the subject mislabeled as the operator).
The read returns at most 50 valid rows newest first by timestamp and ID;
the limit indicator is based on the next valid visible row. Raw properties
and technical request IDs never enter these payloads. An
`access_request_id` is a business record ID, not a correlation token.

The paired integration test in `InstanceSettingsTest` exercises a duplicate
visit, CSV export, a settings change, and a Web Push preference change through
the real HTTP endpoints with disposable users. It verifies exact output fields,
separate storage, event order, UTC timestamps, and private cache headers.

### Audit Trail pagination

The instance and team Audit Trail endpoints return up to 50 projected records
per request and scan no more than 250 source rows, plus one lookahead. Pass
`next_cursor` as the query parameter `cursor` when `has_more` is true, including
when malformed records caused an empty page. The opaque cursor belongs to the
same instance or team scope and uses the timestamp and insertion ID as the
continuation position. Authorization is checked again on every request.
