# Environment files

| Run mode | Template | Private file |
| --- | --- | --- |
| Root Docker Compose wrapper | `.env.example` | Root `.env`, or a dedicated `.env.compose.dev` or `.env.compose.prod` selected with `--env-file` |
| Laravel API on the host | `api/.env.example` | `api/.env` |
| Vite on the host | `web/.env.example` | `web/.env` (optional overrides) |

The files contain only the core starter settings and do not replace one
another. Defaults and feature-specific inputs live in the references below.
Compose reads the root file to configure its services; the production image
does not copy private environment files. Do not commit credentials or copy
deployment secrets into the web directory.

Each template keeps settings with the same prefix together. Docker uses
the API and web names where it supports those settings, and adds its own
registry image, port/mount and service profile inputs. Use separate private
files and credentials per environment; the feature names stay the same.

Set the public base `APP_NAME` once in the API or Docker wrapper. Laravel
derives its service name by adding ` API`; the web uses the existing auth
bootstrap and the install manifest uses the same base. Mail defaults to
the base unless an explicit sender name is configured. Keep `APP_NAME`
stable in a deployed instance unless you intend to rotate its default
cookie and cache/Redis namespaces.

## Docker wrapper

Keep the root template's explicit app name, database driver/host/port,
database name/user, and web port in each private env file. Production connects
to an external database using its Laravel driver and TLS; the dev override runs one local
PostgreSQL container and also needs the published host database port.
Docker controls file polling in the dev override; standalone Vite keeps its
own optional setting.

Copy the root template to a private env file, generate an application key,
pick distinct database passwords, and set the browser-facing `APP_URL`. Use
the [Docker setup](docker.md) for the exact startup and install commands.
The default Compose file requires `PORTAL_API_IMAGE` and `PORTAL_WEB_IMAGE`
from the same production release. Add `compose.dev.yaml` explicitly to build
locally with Vite and hot reload; dev ignores those two variables. To enable
production Reverb inside `compose.yaml`, set exactly `COMPOSE_PROFILES=realtime`
in the private production env file. All three `REVERB_APP_*` values are needed
only then. Host-only API settings are not automatically passed into containers,
and standalone Vite build labels are already baked into the production web
image. Do not share credentials, project names or volumes between modes.

## Run Laravel and Vite separately

Use two terminals, a fresh local SQLite database, and loopback only. In the
first terminal, copy the standalone sample and set up Laravel:

```sh
cd api
composer install --no-interaction
test -f .env || { cp .env.example .env && php artisan key:generate; }
test -f database/database.sqlite || touch database/database.sqlite
php artisan app:install
```

If Vite is your browser entry, set Laravel's `APP_URL` to its browser origin
(`http://127.0.0.1:5173` in this example). Keep the loopback host spelling
consistent. Start the PHP server on port 19014:

```sh
php artisan serve --host=127.0.0.1 --port=19014
```

In the second terminal, run Vite. The sample is optional because the default
API proxy already points at `http://127.0.0.1:19014`.

```sh
cd web
test -f .env || cp .env.example .env
npm ci
npm run dev -- --port 5173 --strictPort
```

Open `http://127.0.0.1:5173/login` for the frontend or check
`http://127.0.0.1:19014/api/v1/health` for the API directly. The browser calls
`/api` on the Vite origin: no cross-origin API URL is compiled into React.
From inside `web/`, set `VITE_API_PROXY_TARGET` if PHP uses another port;
enable `VITE_DEV_POLLING=true` only when file events are missing. Vite loads
these settings from the web directory; values already exported in the shell
take precedence. Restart Vite after changing an environment file.

Proxy and polling settings are read only by the Vite development server.
The optional public `VITE_SUPPORT_EMAIL` is baked into the frontend when
running the standalone web build. A blank value hides it. For Docker, use the web build argument on a custom image; the deployed
image does not read it at runtime. Do
not put secrets in any `VITE_*` variable. The sidebar also accepts a public build-time `VITE_BRAND_TAGLINE` (up to 120
characters, excluding control and invisible formatting characters). An exported
shell value wins over `web/.env`; values are trimmed. Blank or invalid values
show the localized default (Internal workspace / Ruang kerja internal). This
does not alter the app name, sign-in page, or install manifest.
Auth and realtime capabilities come from the API, as does
the optional public `APP_VERSION` release label. Set that label on the API
deployment using a SemVer-shaped value up to 48 ASCII characters (e.g.
`1.2.3` or `1.2.3-rc.1`); a blank or invalid value hides the label. For a production-style local check,
follow the [root README](../../README.md) to build and serve the whole app
from one loopback port instead of running the development server.

## Standalone production API

Treat the active values in `api/.env.example` as a loopback starting point,
not a production profile. Set `APP_ENV=production`, `APP_DEBUG=false` and
`APP_URL` to the real HTTPS origin. Generate a stable per-install `APP_KEY`,
inject credentials with the deployment's secret tooling, and use durable
SQL storage with a dedicated account. Configure HTTPS session cookies
(`SESSION_SECURE_COOKIE=true`) with trusted proxy handling and keep the
cookie domain unset unless a supported deployment requires sharing it.
When running multiple web/worker processes, use shared database or Redis
stores as required by the selected session, lock and queue drivers.

The standalone sample opts into the first-party feature flags. Set a flag
to `false` if the deployment does not use that feature; omitting a flag
retains its application default. Team and role access still follows the
installation, instance settings, and authenticated permissions. Feature flags
do not provision providers: email verification, recovery and invitations
still require HTTPS and an eligible default `MAIL_MAILER`. Hosted TOTP needs
secure sessions and a shared lock. Passkeys derive origin and RP ID from
`APP_URL` and need a separate secret. Web Push needs VAPID credentials and
a supervised async worker. Never
use the log mailer for real verification or recovery links.

Reverb stays commented until its credentials and same-origin WSS reverse proxy
are configured. Do not start the Reverb server without those credentials.
Keep VAPID and Reverb secrets in the API/deployment only. See
[authentication configuration](auth-configuration.md)
and the [Docker guide](docker.md) for feature setup. Rebuild Laravel's config
cache after changing production environment values, and restart long-lived
processes so they pick up the new configuration. Do not copy `api/.env` into
a container image.

For example, configure MySQL with `DB_CONNECTION=mysql`, `DB_HOST`,
`DB_PORT` (default `3306`), `DB_DATABASE`, `DB_USERNAME`, and a privately
injected `DB_PASSWORD`. With a managed connection URL use `DB_URL` instead
of separate fields. Configure driver-appropriate database TLS. Use
`LOG_CHANNEL=stderr` and `LOG_LEVEL=info` if your platform captures process
logs; otherwise choose and rotate an appropriate sink.

## Role management switches

`ROLE_DEFINITIONS_ENABLED` gates creating or editing custom role definitions.
`ROLE_ASSIGNMENTS_ENABLED` gates assigning or revoking existing custom roles.
These switches apply to the default-scope management screens and API. They are
independent: set definitions to `false` and assignments to `true` to keep role
definitions fixed while authorized administrators manage default-scope grants.
Instance settings and authorization still apply. Explicit team workspaces
continue to follow their own team settings and policies.

The examples enable both switches; Laravel and Compose default them to
`false` if the keys are absent. Before deploying, rename any older role switches
that used the `PORTAL_` prefix in your private env. Only the names above are read.

## Updating an existing env file

- Move any per-feature mailer selection to `MAIL_MAILER`. A DSN configures
  the selected SMTP transport; it does not select it. Other account feature
  switches still apply.
- Keep `APP_URL` at the exact public origin. Passkeys derive their origin and
  RP ID from it, and realtime uses the same origin. A trusted proxy address
  and the passkey user-handle secret remain separate settings.
- Review `AUTH_PASSKEY_ENABLED` before rollout. It now controls enrollment,
  management, and sign-in together. An installation that previously enabled
  management only must decide whether to enable both before deploying.

## Standalone API key reference

The example shows only common starting values. The files below are the
authoritative, searchable reference: every supported API key appears in an
`env(...)` declaration next to its default and a setting note. Search the
exact key in `api/config/` (for example,
`git grep -n SESSION_LIFETIME -- api/config/` from the repo root).
Unspecified keys retain their defaults; only supply settings relevant to your
feature or driver. Listing a provider does not install its library or extension.

| What you want to configure | Where to find the keys and defaults |
| --- | --- |
| App identity/version, locales, key rotation, maintenance | [app.php](../../api/config/app.php) |
| First administrator and default team | [installation.php](../../api/config/installation.php) |
| Teams, role administration, email verification and recovery, TOTP, passkeys, auth guard | [auth.php](../../api/config/auth.php), [auth setup](auth-configuration.md) |
| Web URL prefix | [portal.php](../../api/config/portal.php) |
| SQL, driver TLS, Redis core connection | [database.php](../../api/config/database.php) |
| Session storage, cookie settings and lifetime | [session.php](../../api/config/session.php) |
| Cache and locks, Redis/Memcached/DynamoDB | [cache.php](../../api/config/cache.php) |
| Queue connections, retry timing, failed jobs and SQS | [queue.php](../../api/config/queue.php) |
| Local and S3-compatible files | [filesystems.php](../../api/config/filesystems.php) |
| Mail transport, sender, SES/Postmark/Resend and Slack integration | [mail.php](../../api/config/mail.php), [services.php](../../api/config/services.php) |
| Log level, sinks and retention | [logging.php](../../api/config/logging.php) |
| Reverb connections, trusted origin and server ports | [realtime.php](../../api/config/realtime.php), [broadcasting.php](../../api/config/broadcasting.php), [reverb.php](../../api/config/reverb.php) |
| Browser push and VAPID keys | [web-push.php](../../api/config/web-push.php) |

Public account registration is opt-in (`AUTH_REGISTRATION_ENABLED=false` by default). It requires the exact HTTPS app origin, secure sessions and debug off, not a mailer. Signup uses name, email and password, without generating a username or automatically sending email. After a signup submission is accepted, the web app returns to sign-in with one acknowledgment toast. The account starts unverified without roles or team memberships, and the user can sign in and request access without verifying email. For access review, treat the address as self-declared unless mailbox ownership has been verified; use your usual identity checks before granting access. When outbound mail is configured, signed-in users can request optional verification directly from the access-request screen or use Account after receiving access. Signup, sign-in and access requests never send a verification email automatically. Email-change and team-admission proof requirements are unchanged.
