# Notification delivery

Use the server-only `SendNotification` service from a trusted action.
Choose one audience with `NotificationAudience::global()`, `team($id)`,
`role($roleId, $teamId)`, or `user($id)`. The request only creates a checkpoint in `notification_dispatches`
and enqueues a job in the same application database transaction.
The `notifications` worker evaluates up to 100 candidates at a time, checks
access in bulk, and writes the eligible inbox rows in a transaction with the
next cursor and continuation job. Realtime and push events run only after a
batch commits. There is no public broadcast endpoint or shared socket channel;
Reverb emits only an empty invalidation on each recipient's private channel.

- Global means eligible Portal accounts, not every user or every tenant.
- Team targeting uses explicit membership. Role targeting uses the exact
  Spatie role ID, web guard, matching assignment and user morph type. In
  installed teams mode the role and assignment must also match the explicit
  team and the user must belong to it. In teams-disabled mode pass no team
  for role targeting; team audiences are unsupported.
- An audience never grants access. The only registered notification type is
  access requests, so the existing review permission still applies to every
  recipient. Team targeting does not change the default-team access model or
  give data isolation across organizations. Add a type, inbox/API display
  contract and explicit permission before using the service for another
  business event.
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

The worker intentionally uses the application database queue, not a remote
queue connection: the initial job and each continuation must commit with their
checkpoint. Compose runs `worker` separately from the API; on other deployments
supervise `php artisan queue:work database --queue=notifications --timeout=30`.
Run migrations before traffic. Monitor backlog and oldest pending job age
separately from external push latency. Drain and restart workers when changing
job payload classes or queue names. When upgrading from the old `portal-inbox`
queue, drain it before switching to `notifications`. The notification job
does not store chat messages; a future chat module owns its own message delivery.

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
the drained workers, deploy the new code and run migration `000054` before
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

With the development stack already running, verify from the existing API
container:

```sh
docker compose -f compose.yaml -f compose.dev.yaml exec api composer test:notifications
```

Use the same Compose project name and env file as its startup command. The
runner uses an in-memory SQLite database, disposable application caches, and
fake transports. It neither connects to MySQL nor starts another container or
sends any actual notifications.
