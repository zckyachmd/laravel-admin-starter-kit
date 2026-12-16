# Request debugging and usage analytics plan

This document records what is implemented and what remains planned. No
OpenTelemetry, ELK collector, or database error store is installed.

## Implemented: technical logs

- API responses carry the trusted `X-Request-ID` and local request logs record
  the method, route name, route template, module, status and duration. Error
  records include a controlled explanation; API 5xx exceptions also add a
  safe kind or SQLSTATE, not raw messages or SQL.
- Laravel Context carries the request ID when dispatching a queue job and the
  next unrelated job does not inherit it.
- Signed-in Portal runtime/render/rejection and API 5xx observations log
  `portal.client.error` with an `event_id`, module and kind. Correlated API
  observations also include status and `api_request_id`. The log timestamp
  is server-generated.
- For ELK or OpenTelemetry Collector, see [production collection](../operations/client-error-telemetry.md#production-collection). Treat request/event IDs as searchable identifiers, not metric labels.

## Debugging and access

Use the server-issued `X-Request-ID` as the support reference in the client.
Keep error copy safe and provide a copyable ID. Laravel's log context is populated
at request entry from the trusted edge parameter (or a local generated ID),
including for early denials. Jobs retain their own identity and attempt number;
Laravel propagates and hydrates request context independently per job. Never trust an ID supplied by a public caller.
Never include SQL, bindings, cookies, credentials, raw paths or queries,
notification content, or subscription URLs in context.

Keep effective access separate from activity: Spatie and server policy own what
an account may use. For what actually happened, record a stable module key and
a named action at server boundaries, with a pseudonymous account ID and team
only where legitimately scoped, result, timestamp, and request ID. Decide which denied actions, sensitive reads, configuration changes, exports,
and writes need restricted activity or per-case audit records. Keep trace logs separate from that audit so a
general log viewer cannot reconstruct someone's activity.

## Analytics and performance

See the separate [Portal Analytics implementation plan](portal-analytics-plan.md) for the event dictionary, metric definitions, permissions, and rollout gates.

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
