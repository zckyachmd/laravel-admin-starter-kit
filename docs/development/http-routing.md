# HTTP routing and session policies

The monorepo uses a React build and a Laravel JSON backend with a same-origin,
session-based browser API. There is no Blade rendering, Inertia bridge, or
runtime React SSR for the portal. The installed framework version and package
defaults are pinned by `api/composer.lock`; inspect the corresponding package
version before changing middleware internals.

| Location | Responsibility |
| --- | --- |
| `api/config/fortify.php` | Documented guard, broker, email identifier, headless views and feature toggles; unused keys inherit Fortify defaults. React owns the login view; optional features stay off until wired and reviewed, and Fortify normalizes the configured email identifier. `AppServiceProvider` calls `Fortify::ignoreRoutes()`; the app exposes only the auth routes it owns in the `auth` group of `routes/api.php`. |
| `ServeClientApp` | Invokable web controller for the built client entry. `scripts/build-local.sh` writes `api/storage/app/client/index.html` and the assets. The server returns 503 if the entry cannot be read; it returns HTML with private/no-store and noindex headers otherwise. Laravel route middleware protects admin URLs; the HTML entry does not authenticate or render account data. |
| `ApplySessionApiPolicy` | App-specific policy for the cookie-authenticated browser API, not the public health route. It requests JSON for error rendering, blocks cross-site and same-site subdomain fetch metadata, and adds private/no-store. It does not replace authorization, and it does not force successful CSV attachments to become JSON. |
| `PrepareLoginRequest` | Middleware on the login route only. It rejects replacing an active session, disables remember-me and guards the bcrypt input length. Fortify still owns rate limiting, credential verification and session preparation. |
| `RequireXsrfToken` | Stricter policy for selected cookie-authenticated write routes. It extends Laravel 13's `PreventRequestForgery` but does not accept Laravel's same-origin shortcut, form-body token or plaintext `X-CSRF-TOKEN` fallback. The client must echo its URL-decoded, still-encrypted `XSRF-TOKEN` cookie as `X-XSRF-TOKEN`; the inherited middleware checks the token against the session. It does not issue a second CSRF cookie. |

Use the framework defaults for routes, middleware registration, request
validation and authentication before creating a project-specific adapter.
Keep Laravel's default CSRF middleware for the overall browser session group.
Only opt into the stricter header requirement on routes that explicitly require
it; replacing it with the default alone would change the policy.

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
