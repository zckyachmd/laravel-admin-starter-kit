# Backend

Use the project [README](../README.md) and [architecture](../docs/architecture.md).

## Install the application

Configure `.env`, `APP_KEY`, and a fresh database first. From an interactive
terminal in `api/`, run `php artisan app:install`. It applies pending migrations,
calls `DatabaseSeeder`, syncs settings defaults, provisions the first administrator,
and reconciles the [access catalog](#access-catalog). Provide the admin name,
email, an optional username, and a unique password of 8 characters or more
(up to 72 UTF-8 bytes). Password prompts are hidden. A rerun preserves the first
admin and never promotes an existing user.

For an isolated demo database, run `php artisan app:install --demo`. That flag
runs [DemoSeeder](../docs/development/users-demo.md) after the access catalog is
ready. It requires a local/testing environment, loopback URL, local database,
and Teams enabled. It adds no administrators. Production requires deliberate
`--force`; demo fixtures are never allowed there. Back up an existing database before applying
new migrations and review commands before running them against production.

## Browser authentication

See the [HTTP routing and session policies](../docs/development/http-routing.md)
for the Fortify overrides, React shell, and request middleware responsibilities.

The same-origin browser API starts at `GET /api/v1/auth/csrf`. Keep cookies
and send the decoded `XSRF-TOKEN` cookie as `X-XSRF-TOKEN` on JSON calls to
`POST /api/v1/auth/login` and `POST /api/v1/auth/logout`. Read the latest
cookies after either mutation. Configure HTTPS and `SESSION_SECURE_COOKIE=true`
for deployments, with a host-only session cookie and SameSite Lax. The session
cookie is HttpOnly. A session expires according to the server session lifetime.

`GET /api/v1/auth/session` returns the authenticated account and workspace
context. A missing, expired or revoked session returns 401. A signed-in
account without workspace access returns 403. Invalid and disabled sign-ins
share the same failure response. See [OpenAPI](../contracts/openapi/v1.yaml)
for the response shape and [account policy](../docs/features/account-policy.md)
for available verification features.

The automated suite verifies sequential retries and runs CSRF through the HTTP
kernel with actual middleware and database-backed sessions. Before migrations,
the installer takes a Laravel command lock local to the install host. The
first-admin provisioning claim also uses a database primary key. In disposable
MySQL 8.4 verification the concurrent installer stopped before migrations and
the first one created one admin and one claim. For the checked cases and
same-host boundary, see [baseline evidence](../docs/operations/baseline-evidence.md).

## User-management commands

`app:install` invokes `user:manage create --first-admin` for the initial account. On an installed app, use the guarded deployment-console `user:manage create` path for Members or `user:manage assign-role` for a reviewed elevation. See [account provisioning and Admin grants](../docs/operations/grant-admin.md).

## Account username

Existing users can continue signing in with email. After running the pending
database migration, an authorized user can choose a username in **Account**.
Use 3–32 ASCII letters, digits, dots, underscores, or hyphens, starting with a
letter or digit. Usernames are stored in lowercase and are unique. Leave the
field blank to remove the alias; email remains the recovery address.

For JSON sign-in, send either `email` or `username`, never both, with
`password`. Both identifiers use the same session, rate limit, and required
authenticator. The profile PATCH leaves username unchanged when omitted.
The migration adds a nullable column and a unique index; it needs no backfill
or database reset.

## Account preferences

An enabled administrator can read their preferences at
`GET /api/v1/account/preferences`. The API returns locale `en` and theme
`system` until the first save. Reading defaults creates no database row.
Send both `locale` (`en` or `id`) and `theme` (`system`, `light`, or `dark`)
in a JSON body to `PUT /api/v1/account/preferences`, along with the decoded
`XSRF-TOKEN` cookie in `X-XSRF-TOKEN`. Both requests also require `X-Expected-Account` to match the authenticated session account ID (otherwise HTTP 409). Both endpoints return the preferences
under `data`, and the session identifies the account.

## Catalog conventions

Keep each catalog next to its owning feature. Catalog definitions have no environment flags, database calls, or side effects; a separate application Action owns synchronization. Use the catalog's Artisan command after adding entries; neither command removes existing data.

| Catalog | Definition file | Code that owns synchronization | Command from `api/` |
| --- | --- | --- | --- |
| Roles and permissions | [`PermissionCatalog.php`](app/Platform/Auth/Access/PermissionCatalog.php) | `Actions/Access/SyncAccessCatalog.php` | `php artisan sync:access` |
| Instance setting defaults | [`settings-catalog.php`](app/Platform/Settings/settings-catalog.php) | `Actions/Settings/SyncSettingsCatalog.php` | `php artisan sync:settings` |

Use `php artisan app:install` for first-time setup: it runs migrations, adds settings defaults, provisions the first administrator, and initializes the access catalog. For catalog maintenance on an installed application, run only the command for the catalog you changed. If both catalogs changed, run `php artisan sync:access` and then `php artisan sync:settings`. These are separate transactions. If a step fails, fix it and retry without resetting the database. In production each command requires `--force`.

## Access catalog

`PermissionCatalog` owns the built-in permission constants and default role templates. Add a built-in key once as a constant, then include it in `builtInPermissions()`. The Admin template receives every key as an explicit grant. To supply additional role templates, extend the catalog's `definitions()` and list explicit permission keys. Never rename a persisted permission solely by editing the catalog; use a reviewed migration.

On a database already reconciled by `app:install`, run `php artisan sync:access` to add new permission names, their reserved Admin grants, and missing role templates. It leaves user assignments and existing custom roles unchanged. In production, the deployment operator must pass `--force` after validating the update on a disposable database. See the [access catalog runbook](../docs/adr/0002-spatie-rbac-proposal.md#standalone-additive-catalog-synchronization).

## Instance Settings

Open **Portal → Instance Settings** as an active administrator. The switches control team invitations, direct team additions, role definition edits, or supplemental role assignments. Pausing invitations does not revoke unexpired links. These switches do not rewrite role grants or grant access.

The [settings catalog](app/Platform/Settings/settings-catalog.php) defines each setting by
Spatie group and key (for example, `modules.team_invitations`). Each entry has
a boolean default and its deployment ceiling (including whether it needs the Teams workspace). Use `instance-settings.<group>.<key>.name` and
`instance-settings.<group>.<key>.description` for labels. Maintain both
[English](lang/en/instance-settings.php) and [Indonesian](lang/id/instance-settings.php)
labels. The Portal API keeps the existing flat keys and returns localized labels
for React to render. Treat group and key as stable storage identifiers.

The native migration creates the Spatie Settings table in a fresh database.
Run `php artisan sync:settings` from `api/` to insert missing catalog entries
without resetting saved values. `app:install` runs both steps on new installs. In production the
deployment operator must pass `--force`. Do not publish the vendor table migration
separately: this repository already tracks it. Keep the Spatie database
repository on the default application connection using its standard `settings`
table. Portal writes must lock and audit settings in the same database
transaction; a Redis or renamed-table setup is not supported.

The page URL prefix stays in [`config/portal.php`](config/portal.php). Deployment flags, invitation mailer selection, and local preview settings live in [`config/auth.php`](config/auth.php), not the settings table. Role features require operator flags, off by default. Invitations become available with configured SMTP and the canonical HTTPS origin, or a supported explicit invitation mailer in auth configuration. The saved Portal switch can pause issuance, delivery and decisions without changing the deployment settings. Refresh normal config/route caches after changing operator flags. Changes made from the Portal take effect without rebuilding caches and record the actor and before/after values, never credentials.

### API reference (local only)

Install frontend development dependencies with `npm ci --prefix web` and open
`/api/docs` on the local app URL (the Vite proxy and Docker dev URL work too).
`/api/docs/openapi.yaml` serves the repository’s canonical OpenAPI contract.
The Scalar browser bundle uses the pinned dev dependency, not a CDN. This is a
read-only reference: the request client, credential persistence and Scalar
Agent are disabled. This page makes no browser API calls and returns 404
outside the local environment. Do not expose the development server publicly.

#### Try Request sandbox

From the repository root, run the separate, loopback-only host listener:

```sh
php -S 127.0.0.1:19024 api/scripts/scalar-sandbox.php
```

Open [Scalar sandbox](http://127.0.0.1:19024/) and test the health operation.
By default the sandbox checks the running local app at
`https://starter.localhost:19014/api/v1/health`. A standalone instance can set
`SCALAR_SANDBOX_API_ORIGIN` to its explicit loopback origin (for example
`http://127.0.0.1:8000`). HTTPS verification remains on. The browser sends no
credentials, and the server makes only an uncredentialed health request. No
other API operations, third-party proxy, or public listener are supported.
Never connect this listener to a reverse proxy or tunnel.
