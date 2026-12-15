# Request debugging and usage analytics plan

This document is a plan, not a deployment. Do not install OpenTelemetry or
a collector as part of this work.

## Debugging and access

Use the server-issued `X-Request-ID` as the support reference in the client.
Keep error copy safe and provide a copyable ID. Populate Laravel's log context
at request entry from the trusted edge parameter (or a local generated ID),
including for early denials. Propagate it to queued jobs; each job still has
its own identity and attempt number. Clear context between requests and between
jobs handled by the same process. Never trust an ID supplied by a public caller.
Never include SQL, bindings, cookies, credentials, raw paths or queries,
notification content, or subscription URLs in context.

Keep effective access separate from activity: Spatie and server policy own what
an account may use. For what actually happened, record a stable module key and
a named action at server boundaries, with a pseudonymous account ID and team
only where legitimately scoped, result, timestamp, and request ID. Denied
access, sensitive reads, configuration changes, exports, and writes belong in
the restricted activity audit. Keep trace logs separate from that audit so a
general log viewer cannot reconstruct someone's activity.

## Analytics and performance

For feature usage use a controlled module-entry event, not every API call,
poll, refresh, or click. Aggregate active accounts, module visits, and denials
by time window off the request path. Read those aggregates for dashboards;
use coarse labels for metrics and never use request or account IDs as labels.
Document authorized viewers, retention, and data minimization before rollout.

Measure p50/p95 latency and query count on login/session, Dashboard, and Users
before and after adding events. Separately measure queue lag, delivery latency,
and dropped analytics events. A metrics or analytics failure must not stall
ordinary Portal requests; preserve the integrity of mandatory security audit
records separately. Use disposable fixtures to verify the same ID through
response, app logs, and an induced queued-job failure, with a negative test
that context does not carry over to the next job.
