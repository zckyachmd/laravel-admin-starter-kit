# ADR 0004: Realtime Portal inbox with a pull fallback

Status: implemented behind an operator flag and verified in a private preview.
Production and default installs keep realtime disabled.

## Scope

Use one Laravel Reverb connection per eligible signed-in Portal tab when an
operator enables realtime. Start after the workspace is ready; closing the
inbox panel leaves the connection open so the bell's unread count stays current.
An initial HTTP inbox read seeds the count, then each channel subscription
reconciles once to cover the authorization window and reconnects. Without a
ready connection the panel still revalidates over HTTP when opened, and inbox
data remains in memory only. Web Push independently handles OS notifications.

## Data and authorization

- Use the existing `PortalNotificationCreated` event, which runs after the
  transaction commits. Add a separate broadcast listener with bounded retries.
  A WebSocket service failure must not roll back a notification or prevent Web
  Push delivery.
- Broadcast only `inbox.changed` on a private per-recipient channel. Send no
  notification IDs, contents, counts, actor information, team data, session
  details, or subscription endpoints in the event payload.
- Channel authentication must apply the existing Portal and notification
  permissions, same-origin session and CSRF protections, exact recipient
  matching, and throttling. Re-check recipient access before publishing; close
  the client connection on logout, identity change, or authoritative denial.
  Initial subscription authorization is not perpetual authorization.
- A signal only schedules a coalesced authenticated read. On reconnect, read
  once to recover signals missed while disconnected. Never replay a write or
  persist inbox records in a page, SW cache or browser storage.

## Operations and verification

Use an opt-in WSS route behind the HTTPS edge, an exact origin allowlist, and
internal service ports. Keep Vite HMR separate. Use one Reverb process to start;
only add Redis if multiple Reverb instances need it. Existing non-WebSocket
installs and the current production image must still work unchanged.

Observe aggregate delivery, rejected authorization, reconnect, and API refresh
outcomes in structured logs and counters. Do not collect raw channel names,
browser endpoints, event payloads, or credentials. Report service reachability
separately from queue readiness and delivery success.

Before enabling in preview: prove committed and rolled-back events; two-account
channel isolation; stale session and permission revocation; substantially
delayed or dropped connections; bounded reconnect and one reconciliation fetch;
and existing Web Push behavior. Do not expose or publish the WSS endpoint until
the operator approves the deployment and TLS/origin configuration.

References: [Laravel Broadcasting](https://laravel.com/docs/13.x/broadcasting),
[Laravel Reverb](https://laravel.com/docs/13.x/reverb).
