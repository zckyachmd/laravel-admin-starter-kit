# Backend

Use the project [README](../README.md) and [architecture](../docs/architecture.md).

## Install the application

Configure `.env`, `APP_KEY`, and a fresh database first. From an interactive
terminal in `api/`, run `php artisan app:install`. It applies pending migrations,
runs `DatabaseSeeder` for required defaults and any future catalog seeds, then
prompts for the first administrator with hidden password input. There is no
application catalog to sync yet. Use a unique password of at least 16 characters
and at most 72 UTF-8 bytes. It never promotes an existing user, and completing the
first-admin step once prevents a rerun from creating another administrator.

For an isolated demo database, run `php artisan app:install --demo`. That flag
is allowed only in local or testing and adds a disabled sample account, never a
second administrator or a usable demo credential. Production requires deliberate
`--force`; never use `--demo` there. Back up an existing database before applying
new migrations and review commands before running them against production.

## Browser authentication

The same-origin browser API starts at `GET /api/v1/auth/csrf`. Keep cookies
and send the decoded `XSRF-TOKEN` cookie as `X-XSRF-TOKEN` on JSON calls to
`POST /api/v1/auth/login` and `POST /api/v1/auth/logout`. Read the latest
cookies after either mutation. Configure HTTPS and `SESSION_SECURE_COOKIE=true`
for deployments, with a host-only session cookie and SameSite Lax. The session
cookie is HttpOnly. A session expires according to the server session lifetime.

`GET /api/v1/auth/session` returns the enabled admin's ID, name, and email
only. A missing or expired session returns 401. A signed-in non-admin or an
account disabled after sign-in returns 403. Invalid and disabled sign-ins share
the same failure response. Public registration, password recovery, persistent sign-in and MFA are not part of this checkpoint.

The automated suite verifies sequential retries and runs CSRF through the HTTP
kernel with real middleware and SQLite-backed sessions. Provisioning claims are
serialized by the database primary key. In a disposable SQLite smoke test, two
interactive commands reached password confirmation before either wrote to the
database. Both exited successfully and created one admin and one claim. MySQL 8.4 concurrency remains to be verified. See the release evidence for browser checks.

## Account preferences

An enabled administrator can read their preferences at
`GET /api/v1/account/preferences`. The API returns locale `en` and theme
`system` until the first save. Reading defaults creates no database row.
Send both `locale` (`en` or `id`) and `theme` (`system`, `light`, or `dark`)
in a JSON body to `PUT /api/v1/account/preferences`, along with the decoded
`XSRF-TOKEN` cookie in `X-XSRF-TOKEN`. Both endpoints return the preferences
under `data`, and the session identifies the account.
