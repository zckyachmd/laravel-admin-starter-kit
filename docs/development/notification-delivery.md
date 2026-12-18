# Notification delivery

Use the server-only `SendNotification` service from a trusted action.
Choose one audience with `NotificationAudience::global()`, `team($id)`,
`role($roleId, $teamId)`, or `user($id)`. The request only creates a checkpoint in `notification_dispatches`
and enqueues a job in the same application database transaction.
The `notifications` worker evaluates up to 100 candidates at a time, checks
access in bulk, and writes the eligible inbox rows in a transaction with the
next cursor, continuation job, and initial Web Push jobs for eligible inbox
rows when push is enabled. The Web Push jobs use the same application
database queue, are delayed to give the visible workspace time to claim the
alert, and become visible to workers only after commit. Realtime invalidation
is dispatched after commit. There is no public broadcast endpoint or shared socket channel;
Reverb emits only an empty invalidation on each recipient's private channel.

- Instance notifications retain the existing eligibility policy, not every
  account. An instance inbox never returns team notification rows. Rows written
  before the scope migration stay instance-wide; no team is inferred.
- In installed teams mode, `team($id)`, `role($roleId, $teamId)`, and
  `user($userId, $teamId)` accept explicit team IDs. A team send also requires
  the authorized `initiator` argument. Spatie role IDs and membership must
  match the requested team; the initiator and each recipient are rechecked when
  handling a batch. Teams-disabled installs reject team audiences.
- An audience never grants access. Access requests remain the only registered
  type. Both the team portal entry permission and the type review permission
  are required. Team authorization does not grant instance permissions.
  Add a type, inbox/API display contract and explicit permission before using
  the service for another business event.
- Web Push is requested by default, with an explicit `webPush: false`
  option for inbox-only delivery. It still needs deployment configuration,
  a registered device, and an enabled account preference at delivery time.
  Muting push does not remove the inbox or stop its private update signal.
  Push messages contain generic copy; not the source record, identity, or
  private fields.

Retries and overlapping attempts cannot write the same batch twice: the job
locks the checkpoint and must match its expected cursor. Completed checkpoints
are removed so stale retries do nothing. The first worker fixes the maximum
user ID for the dispatch; membership and permissions are evaluated at delivery
time rather than captured by the request. If a batch permanently fails, use
the failed-job record to investigate and retry the checkpoint. An inbox row
is durable; realtime and Web Push are delivery hints, not guaranteed receipt.
Once a worker claims a device alert it does not retry uncertain provider outcomes:
a crash after the claim or a provider failure can still suppress that push.

The worker intentionally uses the application database queue, not a remote
queue connection: the initial job and each continuation must commit with their
checkpoint. The database queue retry interval must exceed each worker job’s
configured timeout (including 45 seconds for Web Push). Compose runs `worker` separately from the API; on other deployments
supervise `php artisan queue:work database --queue=notifications --timeout=30`.
Run migrations before traffic. Monitor backlog and oldest pending job age
separately from external push latency. Drain and restart workers when changing
job payload classes or queue names. When upgrading from the old `portal-inbox`
queue, drain it before switching to `notifications`. The notification job
does not store chat messages; a future chat module owns its own message delivery.

## Team inbox activation

The staged team endpoints use the team in the URL, not session or client
selection: `/api/v1/teams/{team}/notifications`, its mark-read route, and
`/broadcast-auth` underneath the same prefix. Mount them only with the
session API, CSRF/rate limits used by the instance inbox, and verified
`ResolveTeamContext` membership. The instance URLs and private channel
are unchanged. Each team uses the exact private channel
`private-portal.inbox.{user}.team.{team}`; no shared team channel is signed.
A team invalidation never includes inbox contents, and a scoped push contains
no team, record, or event details. Push subscriptions are account-owned.

An earlier installation must remain on its paired application release. This
fresh-install schema does not reclassify historical notification rows.

## Job-class and dispatch-table cutover

Laravel stores the fully-qualified class in the serialized payload. Before
switching to the names below, stop producers (including scheduled/retry
sources) and keep workers on the **old** release to drain `notifications`,
`portal-realtime`, and `web-push`. Account for every ready, delayed, reserved,
or failed retry referring to the legacy classes:

| Legacy class | Replacement |
| --- | --- |
| `App\Jobs\WritePortalNotificationInbox` | `App\Jobs\Notifications\WriteNotificationInbox` |
| `App\Jobs\BroadcastPortalInboxChanged` | `App\Jobs\Notifications\BroadcastInboxChanged` |
| `App\Jobs\SendPortalWebPush` | `App\Jobs\Notifications\SendWebPush` |
| `App\Platform\Notifications\PortalNotificationType` | `App\Platform\Notifications\NotificationType` |

The enum is serialized inside two of those jobs. The domain event and immediate
listeners are not queued themselves. Inspect the queue database as well as
failed jobs: `queue:work --stop-when-empty` does not establish that delayed
jobs or failed retry records are gone. Do not move arbitrary failed jobs into
the new worker. Retry recoverable legacy jobs on the old release, or explicitly
resolve a permanently abandoned dispatch under the release's operating
procedure. A stranded dispatch checkpoint is a reason to investigate, not to
forge a replacement job or clear a queue.

Proceed only after confirming there are no outstanding legacy payloads and
their dispatch checkpoints are accounted for. Take a database backup, stop
the drained workers, and verify the target schema before
resuming new producers/workers. Confirm that `notification_dispatches` is
the sole active dispatch table. The queue names, notification type
`portal_access_request_submitted`, private channel, broadcast event, and
HTTP contract stay unchanged. Do not add a class alias or retry a stale
serialized payload after switching releases.

In the disposable SQLite fixture with delivery events faked, fan-out for 1,
10, and 50 recipients each used two SQL statements in the request (checkpoint
and queue insert) and 15 in the worker including dequeue. Before the change,
the 50-recipient write path used 303 SQL statements in the request. These
counts exclude provider work and are not production latency measurements.

### Topbar notification states

The current dropdown lists the same latest 25 access-request notifications
in a desktop popover or mobile sheet. Each row is the link to review the
request; selecting an unread row marks it through the existing scoped REST
write. The label, tint and weight communicate unread state without a dot or
arrow. The counter includes unread items outside this window. Rendering
an old-unread empty view does not mean all notifications were read, and the
end marker is shown only at the end of a list the operator scrolled.

Web Push stays separate from the inbox and Reverb. A disabled response from
the authenticated push-config read is not an inbox error; it suppresses the
device row. Unsupported browsers can read only server availability without
sending a device fingerprint. Show a compact opt-in only for an available,
supported, unregistered device; explain blocked permission or an unsupported
device without offering setup. The iPhone/iPad hint is not an install action.
A registered device or a pending first config read does not add a banner.

### Foreground alert and background push

The inbox remains the source of truth. A visible, focused Portal window can
claim recently arrived unread items via the session- and team-scoped
`/notifications/presentation` endpoint. The server grants a single alert
channel per notification and browser installation. Claiming an alert does not
mark it read. A browser that has an active push subscription provides a digest
of its own endpoint; the server matches it within the signed-in account. A
browser without push can still claim a toast using its installation ID.
Tabs that share a browser installation share the same alert slot. The browser
uses one Sonner toast per fetched batch and never replays the initial inbox.

The push worker waits four seconds before competing for each opted-in
registration's alert slot. An active iPhone can claim Sonner while an inactive
Chrome registration still receives push. If all registered devices are inactive,
each is eligible for one push. The account's preference can disable push for
all devices; the inbox remains shared. A different team workspace does not
get to claim the item. Sound for system notifications follows OS/browser
settings. No Web Push is sent just to wake a visible client.

A foreground reservation expires after four seconds. The browser acknowledges
the reservation only after a paint opportunity while still focused; a late
response, blur or closure before then leaves the reservation unacknowledged.
When the first push worker is blocked by a reservation, it schedules one
follow-up limited to those pending devices. After expiry the worker can take
over the slot, still checking unread state, scope and the current push
preference. Other devices can get their push without waiting. Inbox-only
alerts and browser installations without push still use the same toast path.

The inbox is authoritative; this is not exactly-once display. If a toast
paints but the ACK is lost, a fallback push may also appear. A timeout from the
push provider is likewise ambiguous and is not retried blindly. The ledger
records routing, not proof that someone saw the alert.

Enable private Reverb in production for prompt foreground delivery. Without
Reverb, inbox refresh on opening or regaining focus remains available and
background push can win the alert claim. No polling is used in development
or production.

Fresh installs create the per-target delivery ledger directly. Keep older
database and application releases paired; do not mix old and new workers or
reuse old database migrations from this release.

### Foreground toast presentation

Timed Sonner toasts dismiss after five seconds by default. A persistent toast
can be selected per call, without an auto-dismiss indicator. The icon and
labeled action are optional; a toast without an action button can make its
body a keyboard-accessible link or button. The separate round close button
overlaps the upper-right corner and never opens the action. Desktop reveals
it on hover or focus; touch shows it by default.

When the unread count increases in the same visible inbox, only the count
badge animates, once. The first load, a scope change, and marking items read
do not animate it. Reduced motion suppresses both badge movement and the
moving timer line.

### Inbox pagination

Instance and team inbox reads return at most 25 rows ordered by descending creation time and ID. `filter=unread` applies before paging; the default is `all`. Return the opaque `meta.next_cursor` as `cursor` with the same filter and inbox path; `null` means the last page. The server verifies the current permission and binds each cursor to the authenticated recipient and instance/team scope. Each response and successful mark-read returns the total unread count for that scope, not the size of the loaded page.

### Directory presence

Set `DIRECTORY_PRESENCE_ENABLED=true` to enable short-lived presence in the application-wide Users directory. It requires the existing Reverb profile, a valid first-party origin, a working queue configuration, and shared database or Redis cache. It is disabled by default; it does not add a worker or public WebSocket channel. Team directories do not receive directory presence.

Only authenticated workspace tabs submit their own lease. A fresh active tab makes a user Online; a fresh but inactive tab makes them Idle. Offline means a previously observed user has no fresh leases; accounts without a recent observation remain unknown. A closed or revoked tab stops refreshing and may remain visible for up to 90 seconds. Up to 12 tabs per account are tracked. Observations expire after 10 minutes and are not exported or written to audit history.

Only accounts with existing Users directory access may subscribe to the private invalidation channel. It carries no user IDs, timestamps or status data. At most one invalidation per ten-second window is queued on the existing portal-realtime worker; viewers then reconcile their authorized directory. The API returns status only for rows in that response. Disabled, unavailable and unobservable states do not create an Offline badge. A history-enabled avatar can independently show the last accepted heartbeat in its tooltip, localized in the viewer’s display timezone. This timestamp is not a login or an offline transition. Unknown live status stays neutral, even if a historical heartbeat exists. No heartbeat means no timestamp, and this history is not exported.
