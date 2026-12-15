# Portal network audit

## Baseline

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

When operator-enabled, opening inbox adds a same-origin WSS connection and a
private-channel authorization POST. It must not add a duplicate initial
inbox GET. One burst of invalidation events should result in one coalesced HTTP
refresh; an actual reconnect should reconcile once. No periodic inbox polling,
external Pusher transport, or connection while the panel is closed. An
unavailable socket leaves the REST path functional. Web Push is independent.

The HTTPS Mac preview smoke observed one WSS connection, one successful private
authorization POST, one initial inbox GET, and one additional GET after one
empty Reverb signal. Closing the panel closed the socket. The request ID on
the authorization response matched the edge and Laravel logs. These are
browser-fixture and preview checks, not iPhone hardware or production tests.

Use the HTTP `X-Request-ID` header to correlate sanitized edge and application
request logs. Never put a session cookie, full URL, raw query, or notification
body in a network-audit attachment.
