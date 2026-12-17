# Test layout

- **Laravel endpoint behavior:** `api/tests/Feature/Api/V1/` mirrors the transport version. Auth includes real session, invitation, recovery, TOTP and passkey entry points; Account covers the authenticated account surface; Users covers directory and CSV export; Roles covers permission checks and role definitions. Portal covers operational API endpoints. For a future V2 contract, add a V2 group while keeping unchanged domain tests shared.
- **Laravel workflow and domain behavior:** use `Feature/Console` for Artisan commands, `Feature/Integration` for application composition and persistence, `Feature/Security` for security behavior independent of a transport version, and `Unit/Support` for small helpers. Add other folders only when tests need them.
- **React:** small tests live under `web/tests/`, mirroring their feature module or shared component. Use `web/tests/integration` when a test composes multiple features. Keep generated OpenAPI types checked against `contracts/openapi/v1.yaml`.
- **Cross-app smoke:** follow the [local baseline](../../README.md#local-baseline) in a disposable checkout. See the [restore guide](../operations/restore.md) for database recovery rehearsals.

## Script retirement verification

Baseline: `ac6b8db6eb8633daa175ef1ac45cfd93dde40303`.
Before retirement, these commands passed:

- The Compose validation and its two Docker shell checks passed.
- The OpenAPI route inventory passed with 54 default and 103 configured
  operations, with and without route cache.
- `python3 -B docker/tests/ingress-proxy.test.py`, using isolated loopback Nginx.
- `python3 -B -m unittest discover -s docker/tests -p test_release_images.py`,
  with five passes.

Initial failures exposed two Pint findings and 29 missing packages in the
local Composer install, including Spatie Activitylog. The notification run
reported 19 errors and 18 failures across 72 tests. After restoring the
locked Composer packages, all 72 tests passed with 1,173 assertions. Pint
fixed the two files and the PHP and web static checks passed. The first
cross-app build could not resolve `lucide-react`. An offline `npm ci` in
the disposable checkout restored the locked frontend dependencies and the
build passed. The original browser port was occupied, so the browser rerun
used another loopback port.

The MySQL 8.4 and PostgreSQL 17 PHPUnit lanes passed after restoring the
locked packages and allowing the isolated database servers to start.
PostgreSQL reported 58 passes and one skip. The initial restore fixtures
called the status action using an old signature. The fixtures now supply
the persisted status revision and an audit reason. Both rehearsals then
verified restored data and audit history, access record removal, and an
unchanged source. The SQLite HTTP fixture needed the expected account ID on
logout and status changes, plus the current directory and status fields.
After those changes, the installer, HTTP, directory, status, audit history, and
preferences verification passed. PHPUnit reported 459 passes and two skips.
Vitest reported 374 passes.

Release image pairing against pulled production artifacts and the realtime
gateway against a deployed HTTPS origin were outside the disposable run.

The cross-app Playwright run completed with 200 passed, 21 failed and two
skipped. Twenty failures occurred in Chromium scenarios covering notifications,
account preferences and layout, settings, locale, activity, offline behavior,
roles, teams and theme. The WebKit case failed because its Playwright browser
executable was not installed. After installing WebKit in a temporary directory,
the WebKit case passed. Both native passkey/TOTP cases also passed with their
explicit localhost fixture. The notification fixture was updated to include
its type, and both notification journey cases passed. The skipped recovery cases
passed in a 16-test MySQL run. Isolated reruns passed for each affected browser
file after correcting stale assertions, the session retry behavior and preference
confirmation language. The complete suite still shares fixture state and has not
been rerun successfully as a single run.

Use `npm --prefix web run api:check` to check generated types against OpenAPI.

## Cross-app contract and browser tests

The web app owns `web/tests/contract/`, `web/tests/e2e/` and `web/tests/playwright.config.ts`. The locked runner is installed by the normal `npm ci --prefix web`; no root npm package is required. From the repository root of a disposable checkout with Composer dependencies installed:

- `npm --prefix web run test:contract` verifies real Laravel HTTP responses against the contract.
- `npm --prefix web run test:e2e` opens the built React portal with a fresh Chrome profile and a fictional administrator.
- `npm --prefix web run test:integration` runs both. Use a host with Chrome available; the runner does not download a browser or touch an existing Chrome profile.

Run these from a clean environment when an interactive shell stores other app connection settings:

```sh
env -i PATH="$PATH" HOME="$HOME" TMPDIR=/tmp npm --prefix web run test:integration
```

The browser runner starts a fresh loopback server, database and queue worker for each test and stops them afterward. It refuses app environment files and does not send email. No extra fixture, mock server, or module directory is required for the tests currently shipped.

On Windows run these npm commands in Git Bash or WSL with PHP (PDO SQLite) and Google Chrome available to that environment. The fixture listens only on loopback port 18936; set `CROSS_APP_PORT=18937` before the command if 18936 is in use.
