# Optional realtime inbox preview

The notification row is authoritative. An after-commit event can schedule a
short-lived, empty `inbox.changed` signal on the recipient's private channel.
A WebSocket connection is not authorization; reconcile against the HTTP inbox,
and keep the existing HTTP behavior when this feature is off or unavailable.
Web Push remains separate for background delivery.

Realtime is disabled by default. In an isolated HTTPS preview, configure
`PORTAL_REALTIME_ENABLED=true`, secure session cookies, an asynchronous queue,
and unique `REVERB_APP_ID`, `REVERB_APP_KEY`, and `REVERB_APP_SECRET` values.
The public client key is at least 16 URL-safe characters; use a random secret at
least 32 characters long. Only the public key and fixed WSS path are returned.

- Set `APP_URL` to the exact external HTTPS origin, including any non-default
  port and no trailing slash. The browser, API, and Reverb use this same origin;
  do not use the private PHP listener address as the application URL.
- If the preview serves PHP over HTTP behind a separate, trusted process,
  pin its exact address in `PORTAL_REALTIME_PROXY_IP`. The TLS edge must
  overwrite `X-Forwarded-Proto`, preserve the canonical Host and enforce the
  exact Origin on the WebSocket upgrade. Do not point this setting at an
  untrusted or shared ingress. The application does not set global proxy trust.
- In the API network namespace run `php artisan reverb:start` and
  `php artisan queue:work database --queue=portal-realtime --timeout=10 --tries=1`
  with the same preview environment (replace database if a different supported
  durable queue is configured). Reverb binds to API loopback on port 18080 by
  default. In this namespace forward only the public `/realtime/app/…`
  upgrade path to `/app/…`; do not expose the signed `/apps/…` publishing API.
  The upgrade proxy should clear Cookie and Authorization before passing the
  handshake to Reverb. Private subscription authorization uses the separate
  Laravel HTTP POST. The PHP preview image must include `pcntl`.
- The instance auth POST is `/api/v1/notifications/broadcast-auth`; the active team uses `/api/v1/teams/{team}/notifications/broadcast-auth`. Both use the session cookie and XSRF token. A team subscription also requires eligible membership and a scoped grant, and cannot sign a different user or team. The browser drops its old subscription on a scope switch and reconciles unread state against the selected HTTP inbox.

For a production rollout, use the [private production Compose profile](docker.md#optional-production-realtime) and verify proxy, origin, both channels on one connection and
worker supervision; test access revocation, reconnect, and Web Push
separately. Opting out must leave the inbox available over HTTP.
