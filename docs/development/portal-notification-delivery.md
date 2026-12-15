# Portal notification delivery

Use the server-only `SendPortalNotification` service from a trusted action.
Choose one audience with `NotificationAudience::global()`, `team($id)`,
`role($roleId, $teamId)`, or `user($id)`. The service writes one durable inbox
row per eligible recipient in chunks and dispatches each delivery event after
commit. There is no public broadcast endpoint or shared global/team/role socket
channel. Reverb emits only an empty invalidation on each recipient's private
inbox channel.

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

This starter-kit write path is transactional, not an asynchronous campaign
sender. Chunking bounds memory, not transaction duration. Before allowing
high-volume sends, use paged queued fan-out with a stable send key and an
idempotent recipient record. Measure audience selection and inbox writes
against representative data separately from queue delay and provider latency.
A disposable SQLite run with team mode on measured 9, 63, and 303 queries for
1, 10, and 50 recipients (delivery events faked). The per-recipient policy and
inbox writes are still linear; do not treat those counts as production latency.
Drain the Web Push queue and restart its worker when changing the job payload.

Run `php artisan test --filter 'PortalNotificationDeliveryTest|PortalAccessRequestsTest|PortalWebPushTest|PortalRealtimeInboxTest|AccountPreferencesTest'`
from `api/`. The tests use fixtures and do not send Web Push or Reverb traffic
to a live service.
