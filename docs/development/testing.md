# Test layout

- **Laravel endpoint behavior:** `api/tests/Feature/Api/V1/` mirrors the transport version. Auth includes real session, invitation, recovery, TOTP and passkey entry points; Account covers the authenticated account surface; Users covers directory and CSV export; Roles covers permission checks and role definitions. Portal covers operational API endpoints. For a future V2 contract, add a V2 group while keeping unchanged domain tests shared.
- **Laravel workflow and domain behavior:** use `Feature/Console` for Artisan commands, `Feature/Integration` for application composition and persistence, `Feature/Security` for security behavior independent of a transport version, and `Unit/Support` for small helpers. Add other folders only when tests need them.
- **React:** small tests live under `web/tests/`, mirroring their feature module or shared component. Use `web/tests/integration` when a test composes multiple features. Keep generated OpenAPI types checked against `contracts/openapi/v1.yaml`.
- **Cross-app smoke:** run `./scripts/check-local.sh` from a disposable checkout without an environment file. It runs the standard installer for a fictional Super Admin, then checks real HTTP against a disposable SQLite database. See [release checks](../operations/release.md) for PostgreSQL, optional MySQL parity, and operator QA; never run tests against existing production data.


## Which check to run

For ordinary work, run the tests for the area you changed. Use
`scripts/check-quality.sh` for the shared static gate or
`scripts/check-local.sh` for the full local installer and HTTP gate. The local
gate already includes route reconciliation; use `npm --prefix web run
api:routes` on its own when working on the API contract.

Use `scripts/check-compose.sh` when changing deployment configuration or
dev startup. It does not replace `scripts/check-realtime-gateway.py`,
which checks a running HTTPS/WebSocket gateway. Use
`scripts/check-mysql-local.sh` for tests on the real MySQL engine and
`scripts/check-mysql-restore.sh` to rehearse backup and restore. These are
targeted release or infrastructure checks, not seven mandatory steps for
each change.

## Static quality gate

- From the repo root, `php api/vendor/bin/grumphp.phar run --config=api/grumphp.yml`
  runs the same PHP and web static checks as the full local gate. GrumPHP is an API dev dependency; Composer
  does not load its plugin or change local Git hooks during install.
- PHP uses Pint in check-only mode and PHPStan with Larastan at level 5. The
  quality script boots analysis with disposable SQLite configuration, not the
  app's real database. PHPStan runs in single-process debug mode to avoid a
  helper socket on restricted development environments.
- The frontend uses one standard command, `npm --prefix web run qa:static`,
  for ESLint, TypeScript, and drift between OpenAPI and generated types.
  Vitest and Chrome remain part of the full QA above. No second JavaScript
  hook manager or formatter is required.

## Route inventory and generated types

- From a disposable checkout with PHP dependencies and the web lockfile installed,
  run `npm --prefix web run api:routes`. This first verifies the generated types
  against OpenAPI, then compares the HTTP method and path of every mounted v1
  route with the types. It checks the default profile and a separate synthetic
  HTTPS profile with opt-ins configured. It also checks that routes guarded by
  the explicit XSRF middleware declare a required header in OpenAPI, and each
  required header has the corresponding expanded runtime middleware. Four
  existing writes use Laravel's native CSRF guard alone: sign in, sign out,
  profile, and password. The check repeats both profiles with a fresh route
  cache and respects the app's Teams setting chosen before first install.
  Nothing is served; the check does not send email or use a real database.
- If adding an optional v1 operation, update `configuredOnly` in
  `web/scripts/check-api-routes.mjs`. Keep a default-on operation out of that
  list. Treat these as route registration assertions, not proof that responses
  match their schemas or that runtime authorization works.
- Frontend-only development can still run `npm --prefix web run api:check`
  without the Laravel checkout. Run cross-app tests separately for runtime
  behavior and release evidence.

## Cross-app contract and browser tests

The web app owns `web/tests/contract/`, `web/tests/e2e/` and `web/tests/playwright.config.ts`. The locked runner is installed by the normal `npm ci --prefix web`; no root npm package is required. From the repository root of a disposable checkout with Composer dependencies installed:

- `npm --prefix web run test:contract` verifies real Laravel HTTP responses against the contract.
- `npm --prefix web run test:e2e` opens the built React portal with a fresh Chrome profile and a fictional administrator.
- `npm --prefix web run test:integration` runs both. Use a host with Chrome available; the runner does not download a browser or touch an existing Chrome profile.

Run these from a clean environment when an interactive shell stores other app connection settings:

```sh
env -i PATH="$PATH" HOME="$HOME" TMPDIR=/tmp sh scripts/check-local.sh
env -i PATH="$PATH" HOME="$HOME" TMPDIR=/tmp npm --prefix web run test:integration
```

The local check includes lint, typecheck, generated-contract drift, unit/feature tests, build and an HTTP smoke. The browser suite is a separate release check. The runner starts and stops its own loopback server and database. It refuses app environment files and does not send email. No extra fixture, mock server, or module directory is required for the tests currently shipped.

On Windows run these npm commands in Git Bash or WSL with PHP (PDO SQLite) and Google Chrome available to that environment. The fixture listens only on loopback port 18936; set `CROSS_APP_PORT=18937` before the command if 18936 is in use.
