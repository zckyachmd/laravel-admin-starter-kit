# Browser HTTP boundary

The monorepo uses a React build and a Laravel JSON backend with a same-origin,
session-based browser API. There is no Blade rendering, Inertia bridge, or
runtime React SSR in the admin shell. The installed framework version and package
defaults are pinned by `api/composer.lock`; inspect the corresponding package
version before changing middleware internals.

| Location | Responsibility |
| --- | --- |
| `api/config/fortify.php` | Small local overrides over Fortify defaults. React owns the login view; optional features stay off until wired and reviewed, and Fortify normalizes the configured email identifier. `AppServiceProvider` calls `Fortify::ignoreRoutes()`; the app exposes only the auth routes it owns under `routes/api/auth.php`. |
| `ServeAdminShell` | Invokable web controller for the built HTML shell. `scripts/build-local.sh` writes the shell and assets. The server returns 503 if the shell cannot be read; it returns HTML with private/no-store and noindex headers otherwise. Laravel route middleware protects admin URLs; the shell itself does not authenticate or render account data. |
| `BrowserApiResponse` | App-specific policy for the cookie-authenticated browser API, not the public health route. It requests JSON for error rendering, blocks cross-site and same-site subdomain fetch metadata, and adds private/no-store. Its login branch also handles the active-session check, disables remember-me, and enforces the current bcrypt input boundary. It does not replace authorization, and it does not force successful CSV attachments to become JSON. |
| `RequireBrowserCsrfToken` | Stricter policy for selected cookie-authenticated write routes. It extends Laravel 13's `PreventRequestForgery` but does not accept Laravel's same-origin shortcut, form-body token or plaintext `X-CSRF-TOKEN` fallback. The client must echo its URL-decoded, still-encrypted `XSRF-TOKEN` cookie as `X-XSRF-TOKEN`; the inherited middleware checks the token against the session. It does not issue a second CSRF cookie. |

Use the framework defaults for routes, middleware registration, request
validation and authentication before creating a project-specific adapter.
For cleanup, keep the response/cache policy in middleware and move the
login-only rules into a small named Fortify pipeline action or a validated
login boundary. Do not change the current origin, CSRF, or response behavior
as part of a naming cleanup. Re-run browser/auth integration tests whenever
upgrading the CSRF framework implementation.

References: [Laravel 13 controllers](https://laravel.com/php/docs/13.x/controllers#single-action-controllers),
[CSRF](https://laravel.com/php/docs/13.x/csrf),
[Fortify](https://laravel.com/php/docs/13.x/fortify).
