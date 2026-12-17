# Web performance evidence

Measure a compiled build in a disposable checkout, not a Vite development
server. Keep document, JS/CSS, API and realtime requests separate. Never use
production accounts to compare variants. Report fixture timings as such.

## Users directory refresh

At `7aa2e1cb`, a headless Chrome fixture loaded 25 synthetic rows per page.
After initial traffic settled, it either delivered five realtime change frames
in one coalescing window or sent one confirmed API recovery event with an
unavailable Users subscription. For each case the fixture counted directory
GETs and verified the cursor order and retained rows; the following one second
had no extra directory GETs.

| Loaded pages | Rows | GETs after realtime burst | GETs after API recovery | Synthetic JSON bytes per refresh |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 25 | 1 | 1 | 5,108 |
| 3 | 75 | 3 | 3 | 15,360 |
| 5 | 125 | 5 | 5 | 25,664 |

These are uncompressed mock response bytes, not production bandwidth or
backend latency. The burst coalesces into one refresh cycle, but that cycle
re-reads every loaded page. The API also re-runs list filtering, totals and
projection on each GET. Keep the full refresh for confirmed API recovery: it
can pick up list changes the client missed. If routine presence traffic
justifies a separate projection, measure a bounded, permission-checked
snapshot for loaded accounts against this baseline. Preserve query scope,
cursor order, presence expiry and 429 handling; do not add polling.

Use `users-realtime-presence.spec.ts`, `users-query-reconnect.spec.ts` and
`users-query-pilot.spec.ts` under `web/tests/e2e` for the corresponding
behavioral regressions.

## Cold entry: Login vs Dashboard

Compare the current entry with a prototype that dynamically imports the
Workspace shell from the authenticated entry while the session is booting.
Both ran production assets with the same disposable Laravel fixture at
`7aa2e1cb`. On Mac headless Chrome: seven fresh browser contexts per
route/build, disabled HTTP cache and service worker, 35 ms latency,
1 MB/s throughput. “Ready” means the Login identifier or Dashboard sidebar
control is usable, not just that HTML arrived.

| Route | Median ready (current → split) | Completed asset requests by ready | Gzipped JS bytes | Gzipped JS/CSS/font bytes |
| --- | ---: | ---: | ---: | ---: |
| Login | 1,088 → 866 ms | 5 → 5 | 231,555 → 174,242 | 280,724 → 216,681 |
| Dashboard | 1,159 → 1,378 ms | 5 → 12 | 231,555 → 237,076 | 280,724 → 287,058 |

Asset bytes are compressed sizes of the corresponding build files, not wire
bytes. Counts exclude HTML, API, icons and requests after readiness. A separate
run also showed a Dashboard regression of about 230 ms. Keep the current
boundary: the Login improvement does not justify making the authenticated
entry slower. If this is revisited, preload protected-route assets from the
initial entry before evaluating another split. No runtime change was adopted.
