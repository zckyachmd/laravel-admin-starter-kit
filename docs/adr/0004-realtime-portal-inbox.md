# ADR 0004: Shared realtime transport with domain-owned channels

**Accepted.** Reverb carries committed change signals for the signed-in
workspace. HTTP commands and reads remain authoritative. The production
overlay is opt-in; an installation without WSS still works over HTTP.

## One transport, independent subscriptions

- Use one signed-in WebSocket per mounted client. The shared client owns the
  connection and reconnect lifecycle; each feature owns its subscription,
  authorization endpoint, handlers, and reconciliation. Do not create an
  additional transport per domain or open one during the auth screen.
- The session channel is tied to the exact session. The notification inbox
  channel is tied to the authenticated recipient and selected workspace.
  Switching teams only swaps the inbox subscription; it must not interrupt
  the session channel. Removing a feature subscription must not disconnect
  unrelated domains. Logout or session identity change closes the old transport.
- Transport connected is not subscription ready. Track each expected channel
  independently and degrade the status if a required channel is unavailable.
  Reconcile via an authenticated read after joining/rejoining a channel. Do not
  replace missed hints with interval polling.
- Session revocation is authoritative in the database before broadcast. The
  targeted channel gets an empty signal; only the matching client signs out.
  An offline client detects it on reconnect or its next authenticated read.
  A realtime failure cannot undo the committed revocation.

## Persist before fan-out

- Notify only after the database transaction commits. Inbox invalidation
  sends no notification IDs, contents, counts, policy data, or credentials.
  The browser coalesces hints and reads its authorized HTTP inbox. Web Push is
  a separate delivery mechanism; realtime clients do not publish events into
  Reverb. Authentication is exact-channel, same-origin, session + CSRF, and
  scoped by the owning authorization policy.
- A future chat feature may register an account-scoped chat-list channel or an
  authorized active-room subscription when justified. It must not subscribe to
  every room at login. Persist messages with server-assigned sequence/cursor
  and idempotent writes; recover gaps through an authorized paged history
  endpoint after join/reconnect. Do not treat a received frame as proof that a
  message was persisted, displayed, read, or delivered to every device.
- Keep chat's payload, retention, typing/presence and membership-revocation
  policies in the Chat module. Initially use minimal invalidation hints and
  HTTP reads; add direct payloads only with an explicit policy and a measured
  need. No chat tables, public client events, or adapter placeholders are added
  by this decision.

## Operational bounds

Use one Reverb process first, with internal publishing, an exact HTTPS
origin, bounded connections/channels and short WS auth timeouts. The current
channel budget is two (session + inbox); increase it only with a matching
authorized feature and a same-socket integration test. Keep provider push,
database writes and job delivery independent of the public socket. Reserve
queue capacity for security signals only if load tests show contention; measure
enqueue-to-publish latency, reconnects, authorization failures and HTTP
reconciliation, without raw channel IDs, payloads or credentials in logs.

Add Redis-backed Reverb scaling only when a second Reverb node is needed for
availability or measured load. Scaling coordinates live fan-out, not message
durability. Changing the Laravel queue backend is a separate decision. Before
enabling additional capacity, verify multi-node publish/reconnect, connection
budget, membership removal, backup/restore, and rollback. Refer to
[production release](../operations/release.md) and
[notification delivery](../development/notification-delivery.md).
