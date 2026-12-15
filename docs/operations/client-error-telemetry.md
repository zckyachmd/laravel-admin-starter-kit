# Portal client error telemetry

For authenticated Portal sessions, the web client sends bounded categories for React render errors, uncaught JavaScript errors, unhandled rejections, and API HTTP 5xx responses. Reports use the existing same-origin session and XSRF cookie; missing cookies, offline clients, ordinary 4xx responses, and cancelled requests do not trigger retries. Reporting does not block rendering or change how API responses are handled.

Search application logs for `portal.client.error`. Each record contains a server-assigned `request_id` for the report itself, a UUID `event_id`, the authenticated `actor_id`, and allowlisted `module` and `kind` values. Where available, an API 5xx record includes the response status and `api_request_id`. Search for that ID in `portal.http.request` and API exception logs to get the originating route, timing, and error details. The correlated ID is supplied by the client and is useful for lookup, not an authorization or identity assertion.

The browser never sends exception text, stacks, paths/URLs, or request and response bodies. The server selects only validated fields and rate-limits reports by authenticated actor. Keep access to these operational logs restricted and define retention before exporting them to ELK. This feature adds no ELK or OpenTelemetry dependency, no database storage, and no tracking from guest screens.
