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
existing sources with directory export events; the new audit-trail read
model initially serves Web Push preference changes only.

Activity is not a copy of every HTTP request. Record meaningful actions such
as exports, imports, and security-sensitive operations, with an actor, stable
module/action key, outcome, timestamp, and an optional server request ID.
Do not confuse this ID with the business foreign key
`portal_access_request_audits.request_id`. A
business change can produce an activity row in the read model from its audit
record rather than two source-of-truth writes. Use stable event keys, not frontend inference from URLs or SQL fields.
The initial list endpoints cap results at 50; add cursor pagination and
filters before expanding to a full history browser.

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
