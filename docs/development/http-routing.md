# HTTP routing and session policies

The monorepo uses a React build and a Laravel JSON backend with a same-origin,
session-based browser API. There is no Blade rendering, Inertia bridge, or
runtime React SSR for the portal. The installed framework version and package
defaults are pinned by `api/composer.lock`; inspect the corresponding package
version before changing middleware internals.

| Location | Responsibility |
| --- | --- |
| `api/config/fortify.php` | Documented guard, broker, email identifier, headless views and feature toggles; unused keys inherit Fortify defaults. React owns the login view; optional features stay off until wired and reviewed, and Fortify normalizes the configured email identifier. `AppServiceProvider` calls `Fortify::ignoreRoutes()`; the app exposes only the auth routes it owns in `routes/api/v1/auth.php`, mounted by the standard `routes/api.php` entry point. |
| `ServeClientApp` | Invokable web controller for the built client entry. `scripts/build-local.sh` writes `api/storage/app/client/index.html` and the assets. The server returns 503 if the entry cannot be read; it returns HTML with private/no-store and noindex headers otherwise. Laravel route middleware protects admin URLs; the HTML entry does not authenticate or render account data. |
| `ApplySessionApiPolicy` | App-specific policy for the cookie-authenticated browser API, not the public health route. It requests JSON for error rendering, blocks cross-site and same-site subdomain fetch metadata, and adds private/no-store. It does not replace authorization, and it does not force successful CSV attachments to become JSON. |
| `PrepareLoginRequest` | Middleware on the login route only. It rejects replacing an active session, disables remember-me and guards the bcrypt input length. Fortify still owns rate limiting, credential verification and session preparation. |
| `RequireXsrfToken` | Stricter policy for selected cookie-authenticated write routes. It extends Laravel 13's `PreventRequestForgery` but does not accept Laravel's same-origin shortcut, form-body token or plaintext `X-CSRF-TOKEN` fallback. The client must echo its URL-decoded, still-encrypted `XSRF-TOKEN` cookie as `X-XSRF-TOKEN`; the inherited middleware checks the token against the session. It does not issue a second CSRF cookie. |

Use the framework defaults for routes, middleware registration, request
validation and authentication before creating a project-specific adapter.
Keep Laravel's default CSRF middleware for the overall browser session group.
Only opt into the stricter header requirement on routes that explicitly require
it; replacing it with the default alone would change the policy.

## API version boundary

Laravel loads `api/routes/api.php` and adds the `/api` prefix. That file owns
the version prefix, route names, and common middleware. The established
`auth`, `account`, and `users` groups each have one file in
`api/routes/api/v1/`. Keep the stateless versioned health route and the
three small portal endpoints in the entry file. Web pages and Artisan
commands keep their own standard entry files.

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

Portal pages live at `/portal/login`, `/portal/dashboard`, `/portal/users`
and `/portal/diagnostics` by default. The root URL temporarily redirects to
the portal sign-in. Future public pages can be added without a URL prefix.

Set `PORTAL_PREFIX=console` in `api/.env` to move all portal pages under
`/console`. The prefix must be a single lowercase path segment and cannot
be `api`, `up` or `portal-assets`. Laravel sends it in an HTML meta tag so
React Router and navigation agree without rebuilding the frontend. Static
assets stay at `/portal-assets` and API endpoints remain under `/api/v1`.
Refresh Laravel's config and route caches after changing the prefix if
enabled. Verify a custom prefix against the Laravel-served build.

References: [Laravel 13 controllers](https://laravel.com/php/docs/13.x/controllers#single-action-controllers),
[CSRF](https://laravel.com/php/docs/13.x/csrf),
[Fortify](https://laravel.com/php/docs/13.x/fortify).

## Cross-app checks

From a disposable checkout with the API and web dependencies already
installed, run root `npm ci`, then:

- `npm run test:integration` runs both suites with one build.
- `npm run test:contract` exercises live public health and the guest
  session error against the existing `contracts/openapi/v1.yaml` contract.
- `npm run test:e2e` exercises the React sign-in, dashboard, sign-out and
  redirect in installed Google Chrome without opening a personal profile.

The tests build the frontend, start Laravel on IPv4 loopback port 18936,
and create a throwaway SQLite database and one fictional administrator.
They will not start when local API or Vite production environment files are present, send
real email, or reuse an already-running server. Stop any unrelated service
on that port independently or use a separate clean environment. No
Playwright-managed browser download is required. Keep Laravel tests in
`api/tests` and React tests under `web/tests/` (feature, component, app, or frontend integration scope).
