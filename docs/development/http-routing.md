# HTTP routing and session policies

The monorepo uses a React build and a Laravel JSON backend with a same-origin,
session-based browser API. The web server delivers the build output; React owns document routing and rendering, and Laravel owns the API. There is no Blade Portal document, Inertia bridge or runtime React SSR. The installed framework version and package
defaults are pinned by `api/composer.lock`; inspect the corresponding package
version before changing middleware internals.

| Location | Responsibility |
| --- | --- |
| `api/config/fortify.php` | Documented guard, broker, email identifier, headless views and feature toggles; unused keys inherit Fortify defaults. React owns the login view; optional features stay off until wired and reviewed, and Fortify normalizes the configured email identifier. `AppServiceProvider` calls `Fortify::ignoreRoutes()`; the app exposes only the auth routes it owns in `routes/api/v1/auth.php`, mounted by the standard `routes/api.php` entry point. |
| `GET /api/v1/auth/capabilities` | Public, private/no-store, stateless endpoint. Returns only the prefix and request-aware recovery, passkey and invitation availability. It does not issue cookies, inspect user permissions or grant access. |
| `ApplySessionApiPolicy` | Same-origin client API policy, including the public capability read, but not the health route. It requests JSON for error rendering, blocks cross-site and same-site subdomain fetch metadata, and adds private/no-store. It does not replace authorization, and it does not force successful CSV attachments to become JSON. |
| `PrepareLoginRequest` | Middleware on the login route only. It rejects replacing an active session, disables remember-me and guards the bcrypt input length. Fortify still owns rate limiting, credential verification and session preparation. |
| `RequireXsrfToken` | Stricter policy for selected cookie-authenticated write routes. It extends Laravel 13's `PreventRequestForgery` but does not accept Laravel's same-origin shortcut, form-body token or plaintext `X-CSRF-TOKEN` fallback. The client must echo its URL-decoded, still-encrypted `XSRF-TOKEN` cookie as `X-XSRF-TOKEN`; the inherited middleware checks the token against the session. It does not issue a second CSRF cookie. |

Use the framework defaults for routes, middleware registration, request
validation and authentication before creating a project-specific adapter.
Keep Laravel's default CSRF middleware for the overall browser session group.
Only opt into the stricter header requirement on routes that explicitly require
it; replacing it with the default alone would change the policy.

## API version boundary

Laravel loads `api/routes/api.php` and adds the `/api` prefix. The entry
owns V1 registration and the stateless health check. Route declarations
are grouped by responsibility:

| File under `routes/api/v1/` | Responsibility |
| --- | --- |
| `auth.php` | Sign-in, challenge, CSRF bootstrap, session and recovery/invitation entry. |
| `account.php` | The signed-in account's profile, security, preferences and sessions. |
| `users.php` | Operator-facing directory, import/export, status, invitations and assignments. |
| `access.php` | Optional role-definition endpoints under `/api/v1/access`. |
| `portal.php` | Authorized workspace operations: access catalog read, settings, diagnostics and activity. This filename does not add a URL prefix. |

Web pages and Artisan commands keep their own standard entry files.

Place versioned HTTP controllers under `App\Http\Controllers\Api\V1`
and their FormRequests under `App\Http\Requests\V1`, grouped by
capability. Add a versioned Resource only when one is needed; this move
does not change existing serializers or the OpenAPI contract. Actions,
models and policy middleware stay version-neutral. Rebuild route cache
after changing flags that add or remove routes; verify both default and
opted-in route lists and middleware before integration.

## URLs

The API uses resource URLs such as `/api/v1/users`, `/api/v1/activity` and
`/api/v1/diagnostics` regardless of the HTML portal prefix. Those API routes
still require an authenticated, enabled admin; the internal route name group
`api.v1.portal.*` is not a URL prefix. Old `/api/v1/admin/*` URLs are not aliases.
Update OpenAPI and rebuild the frontend together when changing the API.

For Laravel JSON errors, document the common `ApiError` (a display message)
or `ApiValidationError` (message and field-keyed string lists) unless the
operation returns a specific shape. Clients branch on status and documented
fields rather than localized messages. Keep response bodies absent for 204,
leave download streams unwrapped, and retain the minimal authenticated
access-denied session response used for safe sign-out.

Use the shared `ApiRequestId` header on documented responses for Laravel API
paths; an error generated before the request reaches Laravel may not carry it. The
`api:check` command detects generated TypeScript drift; it does not validate
runtime response bodies. Cross-app contract tests exercise selected HTTP
responses from a running Laravel fixture; use endpoint feature tests for
additional status, authorization, and payload cases.

Portal pages live at `/login`, `/dashboard`, `/users`, `/activity`
and `/diagnostics` by default. The root URL temporarily redirects to
sign-in. Unknown document routes do not fall back to the Portal. Future public
pages can use other root URLs; set a prefix if they need the same paths.

### Static and API boundary

Run `sh scripts/build-local.sh`, then `sh scripts/serve-local.sh` to check a
built release on IPv4 loopback; `PORT` defaults to 19014. Dev Vite on port
5173 can proxy JSON requests to the same backend on port 19014; production
does not need Node. The local PHP gateway is for development and tests only.

Use the included [NGINX location example](../../docker/nginx/portal-routes.conf)
inside the canonical HTTPS server block and set its release root/PHP-FPM
address for your deployment. Keep the HTML entry, manifest, hashed assets
and PHP code in one release. The web server serves only the built HTML
entry for matching Portal document routes and real files under the hashed
asset path, plus the explicitly allowlisted Portal manifest and install icons.
Unknown browser document requests may render the same public error shell, but
must retain HTTP 404 and the document security headers. API misses and missing
assets never fall back to `index.html`.
The shared HTML declares the tab icon and opts out of indexing, link following,
snippets and image indexing. The gateway mirrors those directives in
`X-Robots-Tag`. Laravel serves the origin-root `/robots.txt` without a
session. Its wildcard group disallows only the configured portal prefix
(including descendant paths), or just the reserved portal routes when
`PORTAL_PREFIX` is empty. It leaves the root and unrelated public pages
crawlable. On a shared origin, prefer a nonempty portal prefix and use a
separate HTML entry for public pages. With a crawl prohibition, a search
engine may not see the document's noindex directive and can still show a
URL discovered elsewhere; use access control for anything private.
HTML is no-store and no-referrer; the latter also protects reset and invitation
entry paths. This intentionally replaces server-side
HTML access redirects with React navigation backed by the session API.
The document contains no identities, secrets or application data; API
authorization, origin checks, CSRF, and feature guards are unchanged.

For a custom prefix, set the same value in Laravel's `PORTAL_PREFIX` and
the web server's scoped route and redirect. For `/console`, redirect both
`/console` and `/console/` to `/console/login`, and scope the document routes,
install manifest, worker, and offline page to `/console`. The document range
accepts positive JavaScript-safe user IDs, matching the SPA and the offline
worker. Leave the push-click allowlist separate from the document routes. See
[Install Portal](installable-portal.md) for the standalone launch path. For local launch, export
`PORTAL_PREFIX=console` when invoking `scripts/serve-local.sh`; it configures
both the gateway and Laravel for that process. Leave it empty for the root
layout. A nonempty value must be a single lowercase path segment other than
`api`, `up` or `portal-assets`. Refresh
Laravel's config cache when changing it. React reads the prefix at start
from the public API, so no rebuild is necessary. Recovery/invitation links
still use the canonical configured origin plus this prefix. The optional
screens are not rendered when the API says unavailable; their actual
operations retain the server-side feature checks and return 404 when closed.

References: [Laravel 13 controllers](https://laravel.com/php/docs/13.x/controllers#single-action-controllers),
[CSRF](https://laravel.com/php/docs/13.x/csrf),
[Fortify](https://laravel.com/php/docs/13.x/fortify).

## Cross-app checks

From a disposable checkout with the API and web dependencies already
installed using `npm ci --prefix web`, run from the repository root:

- `npm --prefix web run test:integration` runs both suites with one build.
- `npm --prefix web run test:contract` exercises live public health and the guest
  session error against the existing `contracts/openapi/v1.yaml` contract.
- `npm --prefix web run test:e2e` exercises the React sign-in, dashboard, sign-out and
  redirect in installed Google Chrome without opening a personal profile.

The tests build the frontend, start Laravel on IPv4 loopback port 18936,
and create a throwaway SQLite database and one fictional administrator.
They will not start when local API or Vite production environment files are present, send
real email, or reuse an already-running server. Stop any unrelated service
on that port independently or use a separate clean environment. No
Playwright-managed browser download is required. Keep Laravel tests in
`api/tests` and React tests under `web/tests/` (feature, component, app, or frontend integration scope).

### Request correlation

For API calls and `/up`, copy the response’s `X-Request-ID` from the browser’s
Network panel or `curl -i`. Nginx generates it for each request, sets the
trusted FastCGI parameter, and replaces the upstream header so gateway errors
also have exactly one ID. Direct Laravel calls generate their own ID. Caller
`X-Request-ID` values are ignored; do not expose PHP-FPM or populate
`PORTAL_REQUEST_ID` from public headers at a different gateway.

Search for that ID in the log sink for the running mode:

```sh
# Docker production: use the env file and project name used at startup.
docker compose --env-file .env.compose.prod -p starter-prod logs web api | grep -F '<request-id>'
# Docker development: Laravel's daily logs are already available on the host.
grep -F '<request-id>' ./docker/dev-data/storage/logs/laravel-*.log
```

Authenticated client reports of API 5xx failures carry a module, page, status
and the originating request ID when valid. Look for the originating ID in
`api_request_id`; the reporting request has its own `request_id`. Client
diagnostics don't send request bodies, raw URLs, tokens or stack traces.

Edge events (`portal.http.edge`) include status and duration in seconds; Laravel
events (`portal.http.request`) include a stable route name or template, status and duration
in milliseconds. An edge error may have no app event. Successful probes
(`/up`, `/api/v1/health`) return the header but skip access records. Neither event
includes raw URI, query, body, IP, cookie, token, or user identifiers. Treat
these as request completion records, not distributed traces or exception
dumps. Custom Nginx hosts that include `portal-routes.conf` also need the
HTTP-level maps and `portal_api` log format from `docker/nginx/site.conf`.

HTTP API database failures emit a separate `portal.http.database_failure`
event with the same request ID and SQLSTATE if available. Do not attach the
exception, SQL, bindings, or driver error message to this log: these can
include user data. Keep `APP_DEBUG=false` on any shared environment. API
errors remain `private, no-store`, including failures on unmatched routes.

### Public user and team identifiers

See the [public identifier standard and cutover plan](public-identifiers.md).

Users and teams keep integer primary keys and foreign keys internally. The
web client and API use the immutable UUIDv7 stored in `public_id`. For example,
`User.id` in JSON, `/users/{user}`, the team filter, and
`X-Expected-Account` carry public UUIDs. They do not carry database keys. The
API cutover intentionally does not accept old numeric references for Users or
Teams. Role, access-request and audit-entry identifiers are separate types and
are not changed by this rule.

This is an identifier, not authorization or a secret. Scope reads and actions
to the authenticated account and the selected team even when the caller knows
the UUID. Invitation and verification secrets remain separate random tokens.

Run the additive database migration before enabling the new web/API build in
any environment with existing rows. Deploy web, gateway and API together so
their routes and request shapes agree; regenerate the web client from OpenAPI
whenever the contract changes. An old Users deep link using a numeric key no
longer opens a user detail.
