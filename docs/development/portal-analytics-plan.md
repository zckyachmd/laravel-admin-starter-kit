# Portal Analytics implementation plan

Status: prepared, not enabled. The starter kit currently has Activity Tracking,
not a separate analytics event store, dashboard, or exporter. Use this plan
to scope the implementation; do not enable collection just by installing the app.

## What belongs where

| Stream | Answers | Required behavior |
| --- | --- | --- |
| Activity | Who visited a module or performed a selected action? | Recent, permission-gated timeline. Current five-minute visit dedupe stays in place. |
| Audit Trail | Who changed which record, from what to what? | Implement per case. Preserve the transaction and authorization guarantees for selected changes. |
| Analytics | Which modules and workflows are used, and where do people drop off? | Versioned events and aggregate queries. No named user timeline in the analytics dashboard. |
| Technical telemetry | Why did a request, browser, or worker fail or slow down? | Structured logs and separate performance measures. Never use error logs as counts of product usage. |

## Event dictionary

Each producer is explicit and allowlisted. Do not attach a generic recorder
to all routes, clicks, model writes, or browser error events.

| Event | Trigger | Allowed dimensions |
| --- | --- | --- |
| `module.entered` v1 | A signed-in, permitted module first renders on a real route entry. A refresh, same-page locale/theme change, hash change, reconnect, and render retry do not create another entry for that navigation. | `module_key` |
| `workflow.started` v1 | A catalogued task starts at a named, documented step, not just because a dialog rendered. | `module_key`, `workflow_key`, opaque `workflow_run_id` |
| `workflow.completed` v1 | The backend confirms the matching business outcome after commit. | Same workflow keys; optional allowlisted outcome category |
| `workflow.failed` v1 | A catalogued task reaches an explicitly defined terminal failure. Intermediate validation, retries, and cancelled steps are not failures unless the workflow defines them as such. | Same workflow keys; fixed reason category, no raw error |

Start with the existing six module keys. Add workflows only when a module
owner defines one business question and the precise start, completion, and
terminal failure for that task. When a meaning changes, advance the schema
version instead of silently mixing old and new events.

### Event envelope and localization

The analytics schema owns `event_id` (stable per occurrence for idempotency),
`event_name`, `schema_version`, `module_key`, and server-assigned
`recorded_at` in UTC. Derive a pseudonymous actor key at ingestion for
distinct counting; use a deployment-specific identity namespace and never
accept an actor or team from the browser. Pseudonymous records remain
restricted personal data. Use the workflow run ID only to correlate steps,
not as a chart dimension. Keep the optional trusted request ID only in the
restricted diagnostic/raw layer, never in aggregate exports or chart labels.

Persist canonical keys, not translated sentences. Render EN/ID labels in
the client using the same principle as Activity. Adding a locale or renaming
a label never changes the analytics key or splits time series. Stamp events
in UTC and label reports with their configured reporting time zone. Initial
rollups can use UTC calendar days; choose any other reporting calendar before
publishing day-based comparisons and rebuild explicitly when it changes.

### Collection rules

- Keep authenticated first-party transport, explicit CSRF, server-side scope
  authorization, bounded bodies/batches and rate limits. Accept no free-text
  properties, paths/queries, record contents, IPs, email, session/cookie
  values, fingerprints, form inputs, or raw exception text.
- Keep schemas and presentation independent of Spatie Activitylog. Do not
  reconstruct historical page visits, funnel denominators, or duration from
  the deduplicated Activity timeline. Start analytics with a clear first
  coverage date and flag coverage gaps. Analytics outages must not gate any
  user workflow or affect mandatory audit records.
- Make writes idempotent by event ID; retries re-use the original ID.
  Recompute fixed time buckets idempotently in a scheduled job, including
  a defined lookback for late arrivals. Read aggregates, never scan all events
  at dashboard request time. Check duplicate, late and out-of-order events.
- Initial usage reporting is installation-wide, limited to an explicitly
  granted analytics read capability and aggregated views. Add team reports
  only after team attribution at event time and aggregate read isolation
  are both proven. Do not infer the active team from the current membership
  when querying a historical event. Treat small cohorts as potentially
  identifying; suppress them in shared dashboards and exports.

## Metrics and denominators

| Metric | Definition |
| --- | --- |
| Active accounts (day/week/month) | Distinct actor keys that had a qualifying entry or completed workflow in that selected window. Weekly/monthly distinct counts are never summed from daily counts. |
| Module adoption | Distinct accounts with at least one entry into the given module divided by distinct active accounts in the same period and scope. Accounts may count in multiple modules. |
| Module entries | Count of accepted, deduplicated-by-ID `module.entered` events. Report separately from distinct accounts and from the current five-minute Activity visit signal. |
| Workflow completion | Distinct started runs that completed within a defined window divided by distinct eligible started runs in the same cohort. Exclude incomplete observation windows or label them provisional. |
| Workflow duration | Server-observed elapsed time from a matched start to completion; show sample count plus p50/p95. It is not individual time-on-page. |

Do not infer dwell time from tab-open timestamps. If actual engaged time is
needed, study a separate visibility-based design and its privacy/performance
cost before enabling it. App performance (API request p50/p95, client route
ready time, error rate, dropped events, processing lag and query count) is
measured separately from product KPIs.

## Rollout and release gates

1. **Definition:** Approve the event catalog and purposes, read roles, retention
   and deletion owner, reporting time zone, and the first modules/workflows.
   Default off for derived installations. Make a notice and deletion path
   part of enabling collection. Proposed starting review values: raw events
   30 days, daily aggregates 12 months; review against operational and
   privacy requirements rather than treating them as approved defaults.
2. **Collect:** Implement a separate, opt-in event store and producer behind
   a deploy setting. Test exact deduplication, scope, payload redaction,
   feature-off behavior, worker delay and unavailable storage; dashboard
   rendering and critical business writes must not depend on this pipeline.
3. **Aggregate and display:** Add rebuildable aggregates and a separate
   permission-gated Analytics screen. First release: trends in active accounts,
   adoption and entries. Use synthetic fixtures to prove distinct counts,
   rollup rebuilds, enrollment changes, time-zone boundaries, and empty or
   incomplete periods. Do not expose raw events through the screen.
4. **Expand only with evidence:** Add workflow cohorts, completion and
   timing after validating start/end definitions and data coverage. Team
   reports follow only with explicit scope tests. Add an external warehouse
   only if row volume, query speed, or reporting needs justify it.

Before enabling a pilot, compare request counts and p95 startup/route/API
latency to the compiled build without analytics. No new blocking request on
login or navigation; do not collect on every page poll or client refresh.
Run exclusive-load and failure tests with synthetic data, then record an
agreed p95/query budget and measured results. Do not send raw activity or
analytics data to ELK/OpenTelemetry; those remain operational log tools.
