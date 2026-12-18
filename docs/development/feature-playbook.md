# Add a feature

1. Define actor, route, permission, feature flags, success/empty/error states, and endpoint in OpenAPI. Use fixtures with reserved domains. Regenerate types and run the drift check.
2. Build a thin Laravel controller using Form Request, policy and Resource. Keep validation and authorization on the backend. Declare built-in checks in `rules()`; use a `make:rule` object under `app/Rules` for reusable checks the built-ins do not cover. Keep body or query selection explicit where the API contract requires it. Orchestrate transactions/audit in an Action when needed.
3. Add a web feature with route, typed API adapter and UI. Place frontend tests in `web/tests/` under the matching feature or integration group. Use shared components where they fit. Account for keyboard, mobile, English and Indonesian, retries, and session expiry.
4. Prove 2xx and relevant negative cases through actual entry points, no duplicate mutation, and scoped queries. Run server tests, web tests/typecheck/build and contract check. Use MySQL for concurrency, not the SQLite smoke DB.
5. Update the feature index, user guide and operations material when changed. Document exact commands/results and open blockers. Escalate only decisions with real scope or risk, not routine reversible implementations.

Before activating account recovery, review [the recovery design and gates](admin-account-recovery.md). A design note does not authorize configuring an outbound mailbox or enabling the feature.

### Portal connection recovery

The Portal footer begins in Checking while it makes one initial probe. Its read-only dot has a slow, repeating heartbeat while the status is connected and stays still with reduced motion or when disconnected. Diagnostics remains in navigation. A positive response is a point-in-time service observation, not ongoing monitoring or proof that the database is healthy. Browser disconnect events show Offline. On reconnect, the client checks the public `/api/v1/health` endpoint without credentials or cached responses, with a three-second timeout per attempt and at most two automatic retries (after 1 and 2.5 seconds). There is no background polling once connected or after retries are exhausted. Once the workspace is open, it uses one Sonner notice instead of a banner. Offline has no retry button and checks automatically on reconnect. When the browser is online but the server remains unreachable, the same notice offers a manual check. Startup still uses the full-screen connection state.

When the probe succeeds, the client dispatches `health:connection-restored` on `window` (exported as `connectionRestoredEvent` from `@/lib/connectivity-events`). Consumers can refresh safe reads with normal API authorization and abort cleanup. It is not session or readiness proof and must not replay writes. The Portal does not promise offline administration or cache protected data.

### Pengguna server-state pilot

The instance Users directory and its detail drawer share a lazy, in-memory
TanStack Query client. The existing Router URL is the source of truth for
search, filters, sort, and pagination. Cache keys include the reviewing
account and those inputs. The provider is discarded on leaving Users, losing
directory access, or changing reviewer identity or the visible team membership
scope. Selecting a team opens another workspace and never consults this client.
The API still authorizes every read; cache state is not permission state.
The Users URL also stores optional column visibility as a canonical allowlist
(`columns` absent uses defaults; `columns=` hides all optional columns).
This presentation choice preserves router history and shareable links without
changing the directory API query or its cache key. Name, account status, last
sign-in and account creation support server sorting; selecting a new sort
starts from the first page and export uses the same order. Presence is not a
sort field.

Lists and detail reads use the generated OpenAPI client and its abort signal.
Only numbered navigation with the same filters, sort, and page size retains
the prior rows during loading. They are inert, and the pager keeps the last
confirmed range until the new response. A successful status change restarts
directory reads and invalidates the affected detail. Email resend only queues
a message and does not change the directory projection.

Read results are fresh for 15 seconds; unused keys are collected after one
minute. A stale read may revalidate on entering its view, but focus and
reconnect do not trigger automatic refetches. Failed reads are not retried
automatically, and no cache is persisted. Existing session recovery remains
independent. Status history, role screens, exports, and other modules are not
part of the pilot.

The Users directory keeps the table header and scroll viewport during same-account filter, search and sort reads. Previous rows are temporarily inactive and hidden from assistive technology; the new result count and export eligibility are only applied from the matching response. Errors replace the pending presentation normally.

Date displays in the workspace use the account's saved IANA time zone, or the application default (`APP_DISPLAY_TIMEZONE`, normally `Asia/Jakarta`). Selecting the application default keeps the account preference unset; it does not snapshot a zone or use the browser's zone. API datetime values and CSV/XLSX timestamp columns remain UTC ISO 8601 so that files can be compared and imported without ambiguity.
