# Portal network audit

## Historical baseline (before the live bell count)

One compiled-build Chrome run on the Mac with a disposable signed-in account,
390 px viewport, reduced motion, and HTTP cache disabled by the interceptor.
Third-party loads were excluded. Durations are sample observations, not iPhone
or production latency.

| Interaction | Same-origin requests observed | Reason |
|---|---:|---|
| Refresh Dashboard | 9: document, five JS/CSS assets, three GETs | Capabilities and router loading overlap. `auth/session` returns preferences; `health` runs after the shell. No Users, Account, or Settings bundle. |
| Open inbox first time, REST only | 1 GET | Load authorized notification rows. A slow first load uses the inbox-shaped skeleton. |
| Reopen inbox, REST only | 1 GET | Revalidate without discarding previously verified rows or showing the skeleton again. |
| Change theme | 1 CSRF GET + 1 preferences PUT | CSRF and persistence are still required, but the visual is immediate (53 ms in this run while the PUT was held 700 ms). The latest requested appearance is serialized without concurrent preference writes. |
| First navigation to Users | Two deferred JS assets and two GETs | Download the page and shared confirmation code, then fetch the directory and the access-request panel. No repeated Dashboard bootstrap. |

The fastest useful savings are deferred route bundles and immutable caching
of hashed assets. Do not permanently cache session, permissions, CSRF, or
private notification bodies. The first Users visit is the largest remaining
local page-navigation cost; measure bundle/paint and API/query timings
separately before deferring visible directory content.

## Realtime expectations

When operator-enabled, the ready Portal shell opens one same-origin WSS
connection and authorizes its private channel without waiting for the inbox
panel. There is one initial inbox GET for the bell and one reconciliation on
initial subscription or reconnect. An event burst requests one coalesced
refresh. Opening or closing the panel with an active subscription does not
reconnect; logout releases the connection. No periodic inbox polling or external
Pusher transport is used. When realtime is unavailable, opening the panel uses
the HTTP fallback. Web Push is independent.

Desktop Chrome on the Mac preview observed one WSS connection and two initial
inbox reads, then one additional read after one empty signal while the panel
was closed. Opening and closing the panel kept that connection; signing out
closed it. Web Push delivery and physical mobile devices were not part of
this smoke check.

Keep the three-arrival sequence covered in `portal-inbox-realtime.spec.ts`.
Advance to the next signal only after the prior badge is visible; do not wait
20 seconds in CI. Keep the panel closed through all three updates, then verify
the unread tab and recovery after reconnect. The Chromium suite uses a fake
WebSocket and inbox responses. The PHP `PortalWebPushTest` advances a fake
clock through 0, 20, and 40 seconds and checks one queued delivery per event
against a fake push transport. Never send live device push from CI.

Use the HTTP `X-Request-ID` header to correlate sanitized edge and application
request logs. Never put a session cookie, full URL, raw query, or notification
body in a network-audit attachment.
