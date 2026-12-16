# Portal client error telemetry

For authenticated Portal sessions, the web client sends bounded categories for React render errors, uncaught JavaScript errors, unhandled rejections, and API HTTP 5xx responses. Reports use the existing same-origin session and XSRF cookie; missing cookies, offline clients, ordinary 4xx responses, and cancelled requests are not reported. Failures are not retried. Reporting does not block rendering or change how API responses are handled.

Search application logs for `portal.client.error`. Each record contains a server-assigned `request_id` for the report itself, a UUID `event_id`, the authenticated `actor_id`, and allowlisted `module` and `kind` values. API 5xx reports include the response status, an allowlisted page key captured
when the request started, and `api_request_id` when the server supplied it.
The logged `module` is the API module; the server maps the page key to
`page_template`, including the configured Portal prefix. For example, a
Notifications API failure requested from Dashboard has module `notifications`
and page `/dashboard`, even when the response arrives after navigation. Search
by `api_request_id` in `portal.http.request` and API exception logs for the
originating route, timing, and controlled error message. The page and ID are
client hints for lookup, not authorization or proof of a particular visit.

The browser never sends exception text, stacks, paths/URLs, or request and response bodies. The server selects only validated fields and rate-limits reports by authenticated actor. Keep access to these operational logs restricted and define retention before exporting them to ELK. This feature adds no ELK or OpenTelemetry dependency, no database storage, and no tracking from guest screens.

## Production collection

API and Laravel worker write one Monolog JSON record per line to stderr by default
in production Compose. The Nginx API access stream writes a JSON record with
`timestamp` and the same `request_id`. Docker limits each of these services to
five 20 MB log files; this is a disk cap, not a retention or delivery guarantee.
Dev Compose retains the local Laravel log channel.

Export only the documented events: `portal.http.edge` (Nginx `event`);
`portal.http.request`, `portal.http.error`, `portal.http.database_failure`, and
`portal.client.error` (Laravel JSON `message`). Do not forward raw PHP/Nginx
diagnostics, exception logs outside this allowlist, or Docker/runtime metadata
without independent review. Never open the Docker socket to a collector for
this purpose. Restrict access, authorize the destination, use encrypted
transport, and configure retention and parse/drop monitoring before rollout.
Treat `actor_id` as restricted account data; drop it from general-purpose
indexes if it is not needed for support.

- [Elastic Filebeat](https://www.elastic.co/docs/reference/beats/filebeat/filebeat-input-filestream):
  decode the container envelope first, then the inner JSON. For Elastic, map
  the timestamp to `@timestamp`, the event key to `event.action`, and
  `context.route_template` to a dedicated route field, not a raw URL field.
- [OpenTelemetry Collector filelog](https://opentelemetry.io/docs/platforms/kubernetes/collector/components/#filelog-receiver):
  unwrap the container record, parse the JSON, and keep `request_id` as a log
  attribute. Map `context.route_template` to `http.route` and
  `context.error_message` to the readable log body where present. Map native
  Laravel `level_name` to severity. Add service and environment attributes
  in the collector. Do not populate `trace_id` with a request ID: no spans
  or OpenTelemetry SDK are installed.

### Rate-limit and readiness monitoring

Count API `429` responses from `portal.http.request` by environment, stable
`context.route_template`, and `context.status`. Use the edge stream separately
to identify responses that did not reach Laravel; do not add the edge and app
counts for the same request. Keep `Retry-After` on the client response. Never
add raw source IPs, identifiers, tokens, user agents, request bodies, or full
URLs to alert events. Do not promote every normal `429` to an error. Establish
an ingress-verified baseline before deciding alert thresholds or changing
rate budgets.

Confirm alert ownership, routing, collector drop counters, elapsed queue age,
scheduler heartbeat and private readiness in the actual deployment. In a
disposable staging rehearsal, confirm a sanitized rate-limit event can be
collected, alert delivery works, and store or collector outages are noticed.
This repository provides log records and checks, not a running collector or
configured alerts.

Example Laravel log (abridged, synthetic):

```json
{"message":"portal.http.database_failure","context":{"request_id":"3d3dabcc633a9d04d1979abb6f346b2c","method":"PATCH","route":"api.v1.portal.notifications.read","route_template":"/api/v1/notifications/{notification}/read","module":"notifications","status":500,"duration_ms":19,"exception_kind":"database","sqlstate":"23000","error_message":"Database operation failed: integrity constraint violation."},"level_name":"ERROR","datetime":"2026-12-16T00:00:00.000000+00:00"}
```

Unknown routes intentionally have no template. Browser runtime events have a
`page_template` only when their allowlisted module maps to a known Portal
page. The browser does not submit the URL or the error message. An API
failure seen by the browser is joined to the originating API or edge record
using `api_request_id`; if PHP did not run, only edge timing/status is available.

Troubleshooting: a failure in the background visit POST does not generate a
second browser error report, but a server-side failure is still in the API
log under `/api/v1/activity/visits`. A successful visit stores the same
generated API request ID in `activity_log.properties.request_id` for
restricted support lookup. The Activity UI does not disclose that field.
