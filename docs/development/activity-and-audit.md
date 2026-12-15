# Activity, audit trail, and technical logs

These are separate read models, with separate permissions and retention:

| Stream | Question | Example |
| --- | --- | --- |
| Activity | Who did what, where, and with what result? | An operator exported the Users directory. |
| Audit trail | Which record changed, and what were its previous and new values? | A user moved from active to disabled. |
| Technical logs and telemetry | Why did a request, client, or job fail? | An API request returned 500; the logs show its safe error code and request ID. |

Use the existing Laravel Actions and per-domain audit tables as the source
of truth for their historical entries. Use one Activitylog package for new
explicit writes, with distinct log names for user activity and change audit.
Write critical changes and their audit entries in the same transaction; a
rollback leaves neither. Capture a deliberate allowlist of old/new values from
the action, not a raw snapshot or framework observer that misses bulk SQL.
Do not install a second audit package or copy old audit evidence into new rows.

Activity is not a copy of every HTTP request. Record meaningful actions such
as exports, imports, and security-sensitive operations, with an actor, stable
module/action key, outcome, timestamp, and an optional server request ID.
Do not confuse that correlation ID with the existing business
`portal_access_request_audits.request_id` foreign key. A
business change can produce an activity row in the read model from its audit
record rather than two source-of-truth writes. Use stable event keys and cursor
pagination with filters, not frontend inference from URLs or SQL fields.

Keep the existing `/api/v1/activity` summary behind its read capability. A more
complete audit-trail API needs a separate capability and explicit resource-level
authorization and scope. React can share the table, filters, cursor controls,
and locale mapping; only the audit view needs a sanitized before/after detail.

Technical errors stay in local logs for later collection by ELK. Do not store
raw error bodies in the activity/audit tables. Correlate with request IDs where
available, without copying tokens, SQL bindings, payloads, or untrusted
browser strings. Do not enable a collector or OpenTelemetry as part of this
design.
