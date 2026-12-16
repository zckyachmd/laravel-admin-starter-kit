# Activity, audit trail, and technical logs

These are separate read models, with separate permissions and retention:

| Stream | Question | Example |
| --- | --- | --- |
| Activity | Who did what, where, and with what result? | An operator exported the Users directory. |
| Audit trail | Which record changed, and what were its previous and new values? | A user moved from active to disabled. |
| Technical logs and telemetry | Why did a request, client, or job fail? | An API request returned 500; the logs show its safe error code and request ID. |

Spatie Activitylog v5 backs both streams in `activity_log` with separate
log names (`portal_activity` and `portal_audit`). Use the explicit
`App\Platform\Activity\PortalHistory` boundary, not model observers
or raw snapshots. The Users CSV export records that an export was prepared,
not that the client finished downloading it. No filters or rows are recorded.
Web Push preference changes store only the boolean before/after values in
the same transaction; failed writes roll back the preference, and no-ops
create no audit entry. The preference is account-wide, not team-scoped.

Existing per-domain audits remain authoritative for their existing actions
and are neither copied nor rewritten. The activity summary combines its
existing sources with directory export and module visit events; the audit-trail
read model initially serves Web Push preference changes only. Add more audit
events explicitly per case, with a documented subject, permitted before/after
fields and transaction boundary.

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

The Activity page reads only the redacted list: actor ID, timestamp, action,
and module for visit rows. No request identifiers, URL, query, IP, session,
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

## Existing tables: ownership and cleanup gate

Adding `activity_log` does not replace the pre-existing writers. Preserve:

| Tables | Current responsibility |
| --- | --- |
| `account_profile_audits`, `user_status_audits` | Profile and user-status history; both feed Activity and user status additionally has its own endpoint. The profile source does not contain before/after values. |
| `user_import_audits` | Import run identity and results read by Import History. |
| `portal_role_definition_audits`, `portal_role_assignment_audits`, `user_role_audits` | Distinct role-definition, custom assignment, and operator role events. |
| `portal_settings_audits`, `member_invitation_audits` | Portal-wide setting changes and invitation lifecycle, not account Web Push changes. |
| `console_user_creation_audits`, `console_user_two_factor_reset_audits` | Operator account provisioning and recovery. |
| `portal_access_request_audits` | Request lifecycle; its uniqueness and business request foreign-key rules are part of that workflow. |

`portal_settings` (without `_audits`) is a separate cleanup candidate. The
settings runtime uses Spatie's `settings` table; migration 000031 still
copies legacy data, retains unrecognized keys, and supports rollback.
Only drop the old table via a new migration after reconciling legacy and new
keys on a representative upgrade, verifying backup/rollback and fresh
install, and approving retention. Do not rewrite deployed migrations.

If consolidating histories later, do one case at a time. Map original IDs
idempotently, verify counts and fields, retain transaction guarantees and
business uniqueness, and cut over every reader and writer before scheduling
any removal. Do not synthesize values that were never recorded. This
inventory is based on code and migrations, not inspection of live rows.
