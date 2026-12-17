# Docker Compose

`compose.yaml` runs prebuilt production images: Nginx serves the compiled React Portal,
and Laravel serves only the API and health checks via PHP-FPM. Both share one
origin. Production uses an external database supported by the configured Laravel driver; no database service
or database volume is created there. Only Nginx's HTTP port is bound to loopback.

The shared image stages live in `docker/Dockerfile`, with service-specific
configuration in `docker/php/` and `docker/nginx/`. The dev override and
external release pipeline build from the repository root; production Compose
has no build context and does not need the application source tree.
The dev and production API targets share the digest-pinned PHP 8.5 FPM
Bookworm base in the Dockerfile. Composer resolves against PHP 8.5.0,
while the image uses the pinned security patch.

## Names and environment boundaries

The base project name is `starter-prod`; adding `compose.dev.yaml` changes the
default to `starter-dev`. Container names include the project and service,
for example `starter-dev-database` and `starter-prod-worker`.
Keep service names stable:

| Service | Role |
| --- | --- |
| `web` | Vite with hot reload in dev; Nginx and the built Portal in production |
| `api` | Laravel API and migrations |
| `worker` | Runs Laravel queues using the same API image |
| `database` | Dev only: PostgreSQL 17 with host-bound data |
| `mailpit` | Dev only: captures SMTP with host-bound data |
| `rustfs` | Private S3-compatible storage with separate production and development host directories |

Dev image tags are `<project>-api:dev` and `<project>-web:dev`. Production uses
the configured registry images, without a local build. Existing deployments
must keep their explicit `-p` value when upgrading, because changing a project
name selects a different volume. Explicit names use `<project>-<service>`; choose
a unique project name on each host. A fixed container name limits each service
to one replica. Compose service names remain the internal DNS names.

## Development (explicit override)

Use a Docker engine with Linux containers and Docker Compose v2.24.4 or later. On Windows, run these commands in
Git Bash or WSL 2. A checkout inside the WSL filesystem usually gives better file
watching than a Windows-mounted path. Use a distinct Compose project name and
distinct host paths for each environment; project names do not isolate bind mounts.
Use a separate checkout for each development instance to isolate its data.

```sh
cp .env.example .env.compose.dev
docker run --rm php:8.5.14-fpm-bookworm php -r 'echo "base64:".base64_encode(random_bytes(32)).PHP_EOL;'
```

Put the generated value in `APP_KEY` in `.env.compose.dev`, set
`APP_URL=http://localhost:19014`, and choose distinct random values for
`DB_PASSWORD` for the local PostgreSQL role. Keep that file private. If using another
port, change both `PORTAL_PORT` and `APP_URL`.

For a fresh development instance, prepare the bind directories under this
repository's `./docker` directory. Docker Desktop users must share the checkout
with the Linux engine.

```sh
mkdir -p ./docker/dev-data/storage/app/private ./docker/dev-data/storage/app/public ./docker/dev-data/storage/framework/cache/data ./docker/dev-data/storage/framework/sessions ./docker/dev-data/storage/framework/views ./docker/dev-data/storage/logs ./docker/dev-data/postgres ./docker/dev-data/mailpit ./docker/dev-data/rustfs ./docker/dev-data/vendor ./docker/dev-data/node_modules ./docker/dev-data/web-logs
```

### Linux host account access

Set both values in the private Compose env file using the output of
`id -u apps` and `id -g apps` on the Docker host:

```dotenv
HOST_UID=1000
HOST_GID=1000
```

Use a dedicated non-root host account. Compose runs the services with those
numeric IDs, so the account owns files they create on bind mounts on rootful
Linux without user namespace remapping. Prepare directories as that account.
For an existing deployment, stop writers, back up data, and transfer ownership
of the relevant bind directories to the configured identity before restarting.
Migrating from Alpine PostgreSQL to Debian PostgreSQL requires a verified
logical dump and restore into a fresh data directory. PostgreSQL requires
restrictive data directory permissions. Use SQL or a dump to inspect contents.

Production Nginx access and error logs are in
`./docker/production-data/web-logs` (`WEB_DATA_PATH`). Development Vite output
is in `./docker/dev-data/web-logs/vite.log`. Configure host log rotation for
these files. For Nginx, reopen log files after rotating them with
`docker compose kill -s USR1 web` using the deployment's Compose options.
Restart Vite after rotating its redirected output.

For an existing dev instance, stop writers and back up the old project-scoped
`postgres_data`, `mailpit_data`, and `rustfs_data` volumes and `api/storage`.
Copy their complete contents to the corresponding new directories while the
services are stopped, preserving ownership and permissions; verify the copy
before starting. Keep the original volumes for rollback. Empty directories start
a fresh database and object store, they do not migrate previous data. Inspect
PostgreSQL through its client and RustFS through its console or S3 API; their
host directories are internal data formats, not files to edit directly.

```sh
docker compose --env-file .env.compose.dev -p starter-dev -f compose.yaml -f compose.dev.yaml up --build --wait --wait-timeout 360
```

Wait for `up` to succeed before starting the installer. The dev health checks
wait for Composer and npm installs, then check that Vite can reach Laravel.
The dev worker waits for the install and access catalog to become ready
before consuming jobs.
API and worker daily Laravel logs are in
`./docker/dev-data/storage/logs/` (seven daily files by default). No Docker
command is needed to read them:

```sh
tail -F "./docker/dev-data/storage/logs/laravel-$(date -u +%F).log"
```

Keep local Laravel logs private. PostgreSQL output is available via Compose
`logs`. Client logs stay in browser diagnostics or the app's
telemetry, not a synthetic Docker log file. Production continues to use
bounded container JSON logs.

For a dev-only rebuild:

```sh
docker compose --env-file .env.compose.dev -p starter-dev -f compose.yaml -f compose.dev.yaml build api web
docker compose --env-file .env.compose.dev -p starter-dev -f compose.yaml -f compose.dev.yaml up -d --no-deps --no-build --wait --wait-timeout 360 api web worker
```

This leaves the already-running database container and its volume intact.
If PostgreSQL is stopped, start it first. Do not use `down -v` for a rebuild.

Run the installer (then open
[http://localhost:19014/login](http://localhost:19014/login)):

```sh
docker compose --env-file .env.compose.dev -p starter-dev -f compose.yaml -f compose.dev.yaml exec api php artisan app:install
```

The first install prompts for the initial administrator. To prefill the
editable prompts, set `INSTALL_ADMIN_NAME`, `INSTALL_ADMIN_USERNAME` (optional),
and `INSTALL_ADMIN_EMAIL` in the Compose env file, or in `api/.env` when running
Laravel directly. `INSTALL_DEFAULT_TEAM_NAME` is the initial team's display
name, not its reserved slug; it is ignored when Teams are off and never
renames an existing team.

In a private interactive terminal, the default choice generates a strong
password and shows it once after the account is created. Choose **no** to
enter and confirm your own password in hidden prompts. Avoid terminal
recording for this step and save a generated password immediately. Do not
pass `-T` for interactive setup. If Git Bash reports that input is not a TTY,
use WSL 2.

For unattended first install, set the non-secret identity defaults and
explicitly redirect a protected one-line secret file into the installer:
```sh
docker compose --env-file .env.compose.prod -p starter-prod exec -T api \
  php artisan app:install --force --no-interaction --password-stdin < /secure/path/initial-admin-password
```
Use a file from an approved secret store with restrictive permissions.
Never pass passwords in arguments, environment variables, Compose files, or
pipeline tracing. The command does not echo the input. A first install
without an interactive terminal or explicit secret input cannot create an
account; an already-initialized install never reads a new secret or resets a
password. If a later catalog step fails after account creation, keep the
same password and rerun the installer to finish setup.

Edit files in `api/` and `web/` on your host while the containers are running.
Laravel sees PHP changes on the next request. The server does not watch the host
`api/.env`; Compose variables are authoritative. Recreate the API container
after changing its Compose environment, not after changing PHP source. Vite applies React Fast Refresh
for compatible component edits and reloads the page when necessary. The
browser keeps using the same origin for `/api`. No Docker rebuild or container
restart is needed for source edits. Vite refreshes the document for hook-owning Portal shell and inbox modules to avoid reusing incompatible React state. Style edits still hot-update without a document reload.

The Docker dev override keeps polling enabled because bind mounts may not
forward file-change notifications. It is not a root env setting; the
standalone Vite template still allows its own optional watcher override.

Dependency installs are cached in the dedicated `vendor` and `node_modules`
volumes. On a warm restart, a successful install with unchanged manifests,
lockfile and runtime skips the package manager's install, even offline.
Ordinary source edits still hot reload without restarting.

After changing PHP dependencies, stop the worker, restart the API, then start
the worker through Compose so it waits for API health: `stop worker`,
`restart api`, then `up -d worker`. After changing web dependencies, use
`restart web`. Run these with the same project, env file and both Compose files
used to start dev. To force a refresh, stop the worker for PHP and remove just
the matching stamp in its service: `exec api rm -f vendor/.starter-dev-dependencies`
or `exec web rm -f node_modules/.starter-dev-dependencies`; then restart as above.
Never remove database volumes to refresh dependencies. Rebuild the images
only after image or extension changes.

## Production deployment

After the [release gate](../operations/release.md) passes, publish the API
and web image targets from `docker/Dockerfile` through your release pipeline.
The repository has no automatic image publishing workflow; pushing a Git tag
alone does not publish images.

Copy the [root template](../../.env.example) to `.env.compose.prod` and set
independent credentials. Set `PORTAL_API_IMAGE` and `PORTAL_WEB_IMAGE` to the
two references from the **same release**. Prefer immutable digests to mutable tags. Both are required for production, and may point to
any trusted OCI registry. For a private package, authenticate Docker to the
registry with read-only package access before starting; a public GHCR package
can be pulled anonymously. Set `APP_URL` to the canonical HTTPS origin and
keep a durable copy of `APP_KEY`. Provision an empty external database and set its Laravel `DB_CONNECTION`,
`DB_HOST` (not the dev service alias), `DB_PORT`, `DB_DATABASE`,
`DB_USERNAME` and `DB_PASSWORD`. The stock image bundles PDO PostgreSQL and
PDO MySQL; PostgreSQL 17 is the tested default. Other engines such as SQL
Server need a derived image with the matching PHP/system driver, and
application/schema QA on the actual target. SQLite is for local/native
tests, not a remote production service in this deployment design.
Sessions, cache and queues use the chosen production database by default.

Use a dedicated database role and restrict the database network to app
hosts. PostgreSQL defaults to `DB_SSLMODE=verify-full` with the system CA
bundle. Use the provider hostname. `DB_SSLROOTCERT` is the trusted CA file
path for either driver; mount the provider's CA inside the container if it
is not already in the image's system bundle. Never reuse the
dev database or credentials.
For a **fresh install only**, first prepare the host directories. The API image
runs as UID/GID 33 and RustFS as UID/GID 10001; ensure the Docker host can
write the configured paths. For default IDs on a Linux Docker host. When setting `HOST_UID` and
`HOST_GID`, use that pair for all three ownership commands:

```sh
sudo mkdir -p ./docker/production-data/storage/app/private ./docker/production-data/storage/app/public ./docker/production-data/storage/framework/cache/data ./docker/production-data/storage/framework/sessions ./docker/production-data/storage/framework/views ./docker/production-data/storage/logs ./docker/production-data/rustfs ./docker/production-data/web-logs
sudo chmod 700 ./docker/production-data/storage ./docker/production-data/rustfs
sudo chown -R 33:33 ./docker/production-data/storage
sudo chown 10001:10001 ./docker/production-data/rustfs
sudo chown 101:101 ./docker/production-data/web-logs
```

Set `API_DATA_PATH` and `RUSTFS_DATA_PATH` for different host locations;
both directories must already exist. Restrict host access because they contain
private data. Docker Desktop paths and ownership depend on its file sharing
configuration. Production Laravel logs remain structured Docker logs with
rotation: use `docker compose --env-file .env.compose.prod -p starter-prod logs api worker web rustfs`.
Existing Compose env files must rename `PORTAL_STORAGE_PATH` to `API_DATA_PATH`
and `WEB_LOG_PATH` to `WEB_DATA_PATH` before upgrading, preserving their values.
Do not edit live RustFS data directly; use the S3 API for object operations.

Existing installations must stop writers, back up and copy the complete old
named `storage` volume to the new host directory preserving contents and runtime
ownership, verify it and retain the old volume for rollback before starting the
new configuration. If migrating an earlier RustFS volume, follow RustFS's
documented migration procedure and validate a restore; do not start against an
empty directory and assume previous objects were moved.

Set the RustFS root credentials as described below, then use the base file:

```sh
docker compose --env-file .env.compose.prod -p starter-prod pull
# Verify the immutable image pairing before starting services (see release guide).
docker compose --env-file .env.compose.prod -p starter-prod up -d --no-build --pull never rustfs api web
docker compose --env-file .env.compose.prod -p starter-prod exec api php artisan app:install --force
docker compose --env-file .env.compose.prod -p starter-prod exec api php artisan app:ready --security
docker compose --env-file .env.compose.prod -p starter-prod up -d --no-build --pull never worker
```

The explicit pull verifies image availability before starting any containers;
`up --pull never` then starts that already-pulled pair. Keep both prior digests
for a compatible rollback. Use the same pair for any per-release smoke test.
The production service definitions never build locally. The dev override
uses locally built images and ignores the production image variables.

For established installations, do not run the fresh-install `up` sequence against old storage. Follow the [release cutover](../operations/release.md#existing-installations-schema-and-worker-cutover) to pause producers, drain old jobs, and migrate before candidate workers or traffic start. Never reset the database to upgrade. Back up the external database,
Laravel storage and the deployment key. An existing MySQL installation is not
an in-place switch: leave its data/volume untouched and plan a separate
verified export, conversion and cutover. Do not run separate dev/prod projects on the same host port.

Put an HTTPS reverse proxy on the same host in front of the loopback HTTP port.
Set `INGRESS_PROXY_IP` to the one exact, dedicated peer address the web
container observes on that connection after any container-network translation.
A host's loopback address is not necessarily the address inside the container.
Confirm the peer privately rather than guessing. With this field blank,
Nginx ignores forwarded client addresses and scheme; HTTPS-only application
features will not recognize proxy-terminated TLS. Invalid values fail startup.
This production gateway setting does not affect the dev Vite HTTPS path.

At the final proxy, preserve only the canonical Host and **overwrite** both
`X-Real-IP` (the actual verified client address, one IP without a port) and
`X-Forwarded-Proto` (the TLS connection scheme). Strip client-provided
`Forwarded` and `X-Forwarded-For` rather than passing them through. With a
chain of proxies, first resolve the client address through documented trusted
hops; never select it from an untrusted client's headers. Restrict backend
access to the configured peer. If translation makes untrusted callers share
that peer, do not enable trust until the network boundary is isolated.
Do not publish PHP-FPM or PostgreSQL or expose the loopback backend to other
clients. On change, recreate the production web service. Before setting any
rate budgets, verify distinct real clients remain distinct at Laravel and that
client-supplied forwarding headers cannot affect address or scheme.

Production enables secure cookies and keeps
`APP_DEBUG` off. The default Portal starts at `/login`. With a custom
`PORTAL_PREFIX` in the Compose env file, mount a matching `portal-routes.conf` in the web
container at `/etc/nginx/portal-routes.conf` (read-only). Keep the container
PHP-FPM upstream as `api:9000` and retain the `HTTPS $portal_https` FastCGI
parameter used by the built image.

Email recovery is unavailable until delivery is configured. The root
template opts in to configured mail, but it has no mailer or credentials.
Without that template the runtime flag remains off. For an operator-managed mail
deployment, add only the required Laravel mail/recovery variables to the API
via a deployment-specific override. Never use database administrator credentials for the application.
Run a supervised `php artisan queue:work database` process from the same API
image and environment, following the recovery and release runbooks.

Production PHP uses OPcache without polling the source tree. Deploy code by
replacing the image/container, not by editing or bind-mounting app code. CLI
OPcache stays off, and the development PHP target retains Composer and normal
file-change behavior. The production image contains GD runtime libraries, not
their development headers or Composer.

The root example owns the normal operator settings. Compose requires
`APP_NAME`, `DB_DATABASE`, `DB_USERNAME` and `PORTAL_PORT` in both modes;
`PORTAL_DB_PORT` is required for the dev override only. Add those names to
existing private env files before restarting. Keep the actual app name,
database identity, ports and existing Compose project name; don't reset
volumes or rotate credentials to match an example. If an old installation
used the previous fallbacks, they were `Laravel`, `starter`, `starter`,
`19014` and (dev-only PostgreSQL) `15432`.

Locale and session preferences pass through when set and otherwise use
Laravel defaults. Docker dev fixes polling internally. Secrets and optional
provider settings stay blank or commented. The example's feature opt-ins are choices
for a new env file, not the fallback behavior when values are absent.

Set one base `APP_NAME` in the private Compose env; omit an “API” suffix.
Laravel's framework name appends ` API`, while the web, install metadata and
default sender use the base name. Neither registry image nor Vite needs a
separate name or rebuild for a rename. Existing installations should plan
for cookie/cache namespace changes when changing the base name.

### Production RustFS container

Production Compose runs RustFS 1.0.7 on one host, with a persistent host bind
and no published API or console port. A single host is not highly
available or a backup; arrange independent backups and test a restore before
relying on it. See the [RustFS Docker instructions](https://docs.rustfs.com/en/installation/container/docker).

Set unique, strong `RUSTFS_ACCESS_KEY` and `RUSTFS_SECRET_KEY` in the private
production env file. Start only the storage service first:

```sh
docker compose --env-file .env.compose.prod -p starter-prod pull rustfs
docker compose --env-file .env.compose.prod -p starter-prod up -d --no-build --pull never rustfs
docker compose --env-file .env.compose.prod -p starter-prod ps rustfs
```

Wait for healthy status. Provision a private bucket and a separate application
credential with list/read/write/delete permissions using an authorized S3
administration client on the same private network. Do not use the RustFS root
credentials as application credentials. Set `AWS_ENDPOINT=http://rustfs:9000`
and the other S3 settings below to that bucket and application credential.
The connection is unencrypted on the Docker network; protect the host and
network, and use TLS for traffic crossing hosts.
Provisioning, bucket permissions, object backup and restore are operator steps;
starting the container does not perform them. Check an authenticated avatar and
directory export against the private bucket before accepting traffic.

### Optional external RustFS storage

Production Compose does not initialize a bucket or contact an S3 service by
default. Laravel's default filesystem remains local, including avatars.
To opt into an operator-managed RustFS server, first provision a private S3 bucket,
then set the following in the private production Compose env:

```dotenv
FILESYSTEM_DISK=s3
AWS_ENDPOINT=https://objects.example.com
AWS_DEFAULT_REGION=us-east-1
AWS_BUCKET=starter
AWS_USE_PATH_STYLE_ENDPOINT=true
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
```

Supply credentials for that bucket only, with the application operations it
needs (list/read/write/delete, not server administration or bucket creation).
Use the provider's trusted HTTPS endpoint and region, keep the bucket private,
and leave `AWS_URL` unset unless the provider needs a separate generated URL for
other consumers of the default disk. Avatars still use the authenticated API;
they never expose the storage endpoint or publish an object URL. The same
`FILESYSTEM_DISK` applies to API and worker; the web image does not get credentials.
Dev Compose always uses its own local RustFS endpoint and fixture credentials.

Changing disks does not move existing files. Follow the
[avatar storage cutover](../features/account-policy.md#avatar-storage-cutover)
before switching an existing deployment.

### Optional authentication, access, and mail

The [optional environment reference](#optional-compose-environment-reference) lists Compose inputs beyond the root template.
Set Teams and role-management ceilings explicitly when the deployment needs
them; instance settings cannot activate a feature denied by its ceiling.
Production defaults to secure database sessions, database cache and queues,
structured container logs, and no external mail. The fixed stores and worker
connection are deliberately not generic overrides in this image.

For a production auth rollout, keep `APP_URL` canonical HTTPS. Set
`AUTH_TOTP_ENABLED=true` for authenticator setup and backup-code management.
Set `AUTH_PASSKEY_ENABLED=true` to enable both passkey management and sign-in.
The exact origin and RP hostname come from `APP_URL`; configure a separate persistent
`AUTH_PASSKEY_USER_HANDLE_SECRET`.

Email verification, password recovery, and Team invitations all use one
`MAIL_MAILER`. To use SMTP, set `MAIL_MAILER=smtp` and supply a valid
`MAIL_URL` SMTP DSN or host, port, scheme and credentials. `MAIL_URL` alone
does not select SMTP. The sender name inherits `APP_NAME` unless overridden
with `MAIL_FROM_NAME`. Password recovery uses this mailer automatically when enabled.
The bundled database worker consumes `password-recovery`, `account-email`,
and `team-invitations`. For account email reservation cleanup, configure the
[Laravel scheduler](auth-configuration.md#account-email-verification-and-changes)
on one application instance. Use the same production env for API and worker;
do not put credentials in the web image. Third-party adapters require a derived image/configuration.

Use the same `AUTH_*` and `WEB_PUSH_*` keys for dev and production, but use a
separate private env file with independent secrets and VAPID keys for each.
Compose dev still blocks external mail, retired production app keys and the
Reverb service; setting a feature flag does not override those policies.
Local TOTP requires a canonical loopback URL and a loopback request as seen by
Laravel. If an IP-changing proxy sits in front of the dev API, use a direct
local Laravel/Vite setup or an isolated HTTPS deployment for TOTP QA instead
of trusting a wider address range.

**Private env cutover:** rename former `DEV_AUTH_PASSKEY_*` and
`DEV_WEB_PUSH_*` keys by removing `DEV_`. Replace retired TOTP enrollment and
backup-code settings with the single `AUTH_TOTP_ENABLED` key. Review each env file separately; do not copy
production values into dev. The old names are not read.

Set the optional public release label through the API's `APP_VERSION` in
either mode; the web image reads it from the API at runtime. The optional public [`VITE_SUPPORT_EMAIL`](../../web/.env.example) is read from
the Compose env in development. For a custom production web image, pass it
as a Docker build argument (`--build-arg VITE_SUPPORT_EMAIL`) when building
the `web` target. The sidebar tagline uses the same split: set the public
`VITE_BRAND_TAGLINE` in the dev Compose env, or supply
`--build-arg VITE_BRAND_TAGLINE="Internal operations"` for a custom production
`web` image before publishing it. Production reads neither value at runtime;
without a tagline, the sidebar uses its localized default.

### Optional production realtime

Use the production `compose.yaml` and existing project name. To opt in, set
`COMPOSE_PROFILES=realtime` in the private production env file, using that exact
value (no lists). The profile starts the private Reverb service and derives the runtime flag
for API and worker. Do not add a second flag in Compose; standalone Laravel
uses `PORTAL_REALTIME_ENABLED` and supervises Reverb independently. The CLI
flag `--profile realtime` alone does not configure the services. Realtime is
independent of Web Push.

Set `APP_URL` to the exact canonical HTTPS origin with no trailing slash
(`https://portal.example.test:8443` if the public TLS port is not 443).
Set a unique `REVERB_APP_ID` (1–64 URL-safe characters), a public
`REVERB_APP_KEY` (16–64 URL-safe characters), and a random
`REVERB_APP_SECRET` (at least 32 characters). Keep the secret out of browser
assets and logs. Compose gives it to API, worker and Reverb, not Nginx.
Pull the matched image pair including the new production gateway configuration:

```sh
docker compose --env-file .env.compose.prod -p starter-prod pull
```

For an existing deployment, drain queues and migrate first using the
[release cutover](../operations/release.md#existing-installations-schema-and-worker-cutover).
Use the same production env file consistently for rollout and
maintenance. The profile runs one Reverb process from the same API image;
Reverb has no published port and only joins the internal realtime network.
The API and queue worker publish internally. HTTP and other queue jobs can
start when Reverb is unavailable. This single-instance service has bounded
connections, message size, memory and process count; no scaling is configured.

Apply the same trusted ingress and header rules above. Forward HTTP/1.1
WebSocket Upgrade and Connection headers for the exact
`/realtime/app/<public-key>` route to the loopback gateway, including when
`PORTAL_PREFIX` is set. Do not rewrite the Origin or proxy `/apps`. The
container gateway rejects incorrect Host/Origin, different keys and non-upgrade
requests, and forwards only WebSocket handshake headers to Reverb. Private
channel authorization stays in the regular HTTPS API, with its session and
CSRF checks.

Run `python3 scripts/check-realtime-gateway.py "$APP_URL" "$REVERB_APP_KEY"`
against the authorized HTTPS candidate to check upgrade routing and
rejections. For a private test CA, pass `--ca-file` with its PEM; the smoke
does not disable TLS validation or submit any signed event.

Before accepting traffic, confirm that HTTPS capabilities advertise the
expected public key, the browser receives a 101 on the WSS upgrade and subscribes
to both its inbox and session channel on one socket, and a notification and
session-revocation event reach their intended clients. Check that a foreign or
missing Origin, a broken upgrade, a wrong key and `/apps/…` get no upgrade.
Confirm ordinary HTTP behavior with realtime disabled, and use separate
checks for Web Push. To disable realtime without removing data, stop and remove only the Reverb
container while the profile is still active
(`docker compose --env-file .env.compose.prod -p starter-prod rm -sf reverb`); it
has no data volume.
Then clear `COMPOSE_PROFILES` in the production env and recreate API/worker/web,
following the same queue cutover procedure. Reverb credentials are not injected
while the profile is disabled.

### Local HTTPS for account security

Set `APP_URL=https://starter.localhost:19014` in the private dev env (match
`PORTAL_PORT`). Create a trusted local certificate for the development
hostname, not a public tunnel or a shared browser-facing CA key:

```sh
mkcert -install
mkdir -p .env.compose.dev.tls
mkcert -cert-file .env.compose.dev.tls/cert.pem -key-file .env.compose.dev.tls/key.pem starter.localhost
```

Recreate the development services with the normal Compose command. Vite
reads the ignored certificate directory read-only; these files are not
production build inputs. Open the exact configured URL on loopback.
Account email verification and password recovery send to Mailpit after
the usual HTTPS and secure session checks. Use a separate random
`AUTH_PASSKEY_USER_HANDLE_SECRET` in the private dev env to test passkeys.
TOTP uses the same secure session and database checks as a deployed app.
HTTP still works without certificate files and does not enable secure mail.
When HTTPS is selected, Vite checks the certificate and key before opening
the listener: readable PEM, matching key, current validity window and exact
hostname SAN. A failed check stops the web service; it does not fall back to
HTTP. This does not check whether the browser trusts the local CA.
On startup, the API reports configured features that cannot run with the
selected origin or settings. Those features stay off; public health and the
ordinary HTTP dev workflow still work where applicable.

### Optional development realtime

The default development stack does not start Reverb. To opt in, use the
existing dev project and a private dev env file:

- Use a literal loopback origin with the published app port, for example
  `APP_URL=https://starter.localhost:19014` using the local certificate above,
  or `APP_URL=http://127.0.0.1:19014` without one. Open that exact URL; do not
  expose the dev stack through a LAN/tunnel.
- Set `COMPOSE_PROFILES=realtime` and provide the three separate
  development `REVERB_APP_*` values above. Generate fresh app credentials
  for development rather than copying production values.
- Run the normal dev command with both Compose files; no extra registry
  image, proxy container, or published Reverb port is needed.

```sh
docker compose --env-file .env.compose.dev -p starter-dev -f compose.yaml -f compose.dev.yaml up -d --build --wait
```

Vite accepts the WebSocket upgrade only for that origin and public key.
The Laravel API still authorizes each private channel. This HTTP exception
is local only; it does not enable realtime on HTTP in production.

## Inspect development mail and S3

- Mailpit inbox: `http://localhost:8025` (`PORTAL_MAILPIT_PORT`).
  The API and worker use `mailpit:1025` only. SMTP is not published to the host
  and has no external relay. `./docker/dev-data/mailpit` keeps captured messages
  across restarts and container replacement. Use synthetic addresses only.
  App email verification and password recovery remain unavailable in standard
  HTTP development; their production HTTPS protections are unchanged.
- RustFS console: `http://localhost:9001/rustfs/console/` (`PORTAL_RUSTFS_PORT`).
  API and worker access the private S3 endpoint `http://rustfs:9000` directly.
  The dedicated S3 port 9000 is not published on the host. The dev API prepares its private
  `starter-dev` bucket on startup, and profile avatars use that bucket through
  the existing authenticated avatar API. Development storage does not import
  existing local avatar files; re-upload fixture avatars if switching drivers.
  `./docker/dev-data/rustfs` preserves objects on restart; the console uses only
  the synthetic local access key and secret in `compose.dev.yaml`.

Production Compose includes a separate RustFS service and no Mailpit service.

## Inspect the development PostgreSQL database

The dev override binds PostgreSQL to loopback only, at `127.0.0.1:15432`
by default (`PORTAL_DB_PORT`). Use the database and credentials from the private
dev env file. Production Compose runs no database container. To apply a changed dev port, recreate only the database service
with the same project, env file and Compose overrides; keep the data volume.

## Portal inbox worker

Compose starts `worker` using the same API image and application database.
It processes realtime, inbox, default, Web Push, and team invitation queues in that order. Development Compose routes its SMTP through Mailpit; the app still enforces each feature’s delivery requirements. Verify the worker is running after migration; HTTP health
does not prove inbox processing. Unread counts change after the fan-out batch
commits, not in the originating HTTP response. For deployments outside Compose,
supervise the Compose-equivalent worker command. Reverb's WebSocket server is
a separate process from the queue worker. If delivery volume grows, assign
Web Push its own process so slow provider calls cannot hold up the inbox.

## Optional Portal Web Push notifications

Web Push is off unless the operator explicitly enables it, supplies VAPID
credentials and uses an asynchronous queue. Browser consent is per device; the
Portal inbox remains available without push. Use HTTPS for the Portal. iOS/iPadOS
require a supported Home Screen web app. Supported endpoint origins are
`fcm.googleapis.com`, `updates.push.services.mozilla.com`, and
`web.push.apple.com` on HTTPS. Other providers fail closed until explicitly
supported. The PHP worker must have outbound HTTPS to those origins only; it
does not follow redirects or use an HTTP proxy. Never forward endpoint URLs,
request keys or worker response bodies to monitoring or analytics.

Generate a P-256 VAPID pair in a private operator terminal, for example
`php -r 'require "vendor/autoload.php"; print_r(Minishlink\WebPush\VAPID::createVapidKeys());'`
from the API directory. Set `WEB_PUSH_VAPID_PUBLIC_KEY`,
`WEB_PUSH_VAPID_PRIVATE_KEY` and `WEB_PUSH_VAPID_SUBJECT` (a monitored
`mailto:` address or a public HTTPS contact URL on the operator’s real domain) in the private production env,
not in Git or the frontend. Apple can reject reserved development domains such
as `.test`. Set `WEB_PUSH_ENABLED=true` and restart Compose's supervised `worker`, which already listens on `web-push`.
For a separate Web Push process outside this Compose setup, use the **same API image and environment**:

```sh
docker compose --env-file .env.compose.prod -p starter-prod run --no-deps --rm api \
  php artisan queue:work --queue=web-push --timeout=45 --tries=1
```

The command is foreground; production must let its process manager restart it.
Keep the database queue retry interval longer than the worker timeout, and
restart the worker and API after configuration changes. For a private Compose dev preview, set `WEB_PUSH_ENABLED=true` and the
`WEB_PUSH_VAPID_*` values in its own untracked env file. Use a dev-only VAPID
pair, never production credentials. For Kiri or
another local HTTPS reverse proxy, use its exact browser-facing origin as
`APP_URL` (scheme and any non-default port, no path). Vite derives only that
hostname for its dev allowlist and does not expose the setting to the browser. Recreate only the dev
API, worker, and web services; keep the database and its volumes running.
Enable device notifications in the same HTTPS origin used for the preview.
Disable the feature to stop queueing and delivery;
device disconnect is still possible. To rotate the VAPID pair, disable the
feature and replace both keys for API and worker before re-enabling. Existing
subscriptions do not deliver under the new pair; users have to subscribe anew.
The worker discards queued notifications older than five minutes, removes
provider-expired subscriptions (404/410), and sends generic lock-screen text
only. There are no fallback emails. On shared devices, disable device
notifications before switching accounts.

For delivery diagnostics, inspect structured queue-worker logs for
`portal.web_push.delivery` (one record per job with matching subscriptions)
and `portal.web_push.queue_unavailable` (enqueue failure). The delivery record
contains outcome counts and processing `duration_ms`, without account or device
identifiers. `accepted` means the provider acknowledged it, not that a device
displayed it. `expired` means a 404/410 registration was removed;
`provider_transient` is 429/5xx, `provider_rejected` is another non-success
provider response, and `transport_unavailable` covers failures without a
provider response. Use warning counts and the queue backlog to investigate
failures; normal outcomes are info-level. No matching subscriptions means
no delivery record. App liveness (`/up` or `/api/v1/health`) does not prove
the queue worker, credentials, or downstream devices are ready.


## Optional Compose environment reference

Start from the [root template](../../.env.example), which opts in to Teams
and role management plus production TOTP, passkeys, account email, recovery
and Web Push. You can set any of its flags back to `false` in your private env.
Teams still needs a Teams-enabled installation; hosted auth still needs HTTPS,
and credential-dependent features stay unavailable until configured. The
template sends no external mail or push without valid private settings.
Reverb and local-only security previews remain separate opt-ins.

The reference below shows **example values and optional defaults**. Keep
the required operator values in the private env file; the Compose files do
not duplicate them. A blank secret or address is intentionally unset. Do not paste dummy credentials
into production. Options under Development affect only the dev override.

### Application, session and database (both modes)

```dotenv
# APP_NAME, PORTAL_PORT, DB_DATABASE and DB_USERNAME are required.
APP_NAME=Laravel
# Optional API-owned public release label. Blank hides the version.
APP_VERSION=
# If changing the dev browser port, update APP_URL to match it.
PORTAL_PORT=19014
APP_LOCALE=en
APP_FALLBACK_LOCALE=en
SESSION_LIFETIME=120
SESSION_EXPIRE_ON_CLOSE=false
# Blank means /login; a custom production prefix also needs matching Nginx routes.
PORTAL_PREFIX=
# Engine, host and port are required. "database" is the dev alias only.
DB_CONNECTION=pgsql
DB_HOST=database
DB_PORT=5432
DB_DATABASE=starter
DB_USERNAME=starter
# Production defaults to verify-full.
# DB_SSLMODE=verify-full
# DB_SSLROOTCERT=/etc/ssl/certs/ca-certificates.crt
```

### Installer defaults (both modes)

```dotenv
# Optional first-install values. Never put the administrator password here.
INSTALL_ADMIN_NAME=
INSTALL_ADMIN_USERNAME=
INSTALL_ADMIN_EMAIL=
INSTALL_DEFAULT_TEAM_NAME="Default team"
```

### Teams and role management (both modes)

```dotenv
# Optional Teams features (both modes). Require a Teams-enabled installation.
TEAM_WORKSPACE_ENABLED=false
TEAM_ACCESS_REQUESTS_ENABLED=false
TEAM_MEMBER_ADMISSION_ENABLED=false
ROLE_DEFINITIONS_ENABLED=false
ROLE_ASSIGNMENTS_ENABLED=false
```

### Production key rotation and logging

```dotenv
# Production application key rotation and logging.
# Optional: comma-separated retired Laravel keys; use only when rotating APP_KEY.
APP_PREVIOUS_KEYS=
LOG_LEVEL=info
```

### TOTP and passkeys

```dotenv
# Production authentication. TOTP enrollment requires backup codes as well.
AUTH_TOTP_ENABLED=false
AUTH_PASSKEY_ENABLED=false
# APP_URL supplies the exact HTTPS origin and its lowercase hostname supplies the RP ID.
# Stable private random secret, distinct from APP_KEY.
AUTH_PASSKEY_USER_HANDLE_SECRET=
```

### Production SMTP

```dotenv
# Production mail: default does not send. Opt in to SMTP using MAIL_MAILER=smtp
# or select smtp explicitly for the relevant account/Team workflow below.
# Set MAIL_URL (its DSN wins) OR supply SMTP host/port and optional credentials.
# Provider/API adapters not bundled in this image require a derived image.
MAIL_MAILER=log
MAIL_URL=
MAIL_SCHEME=
MAIL_HOST=127.0.0.1
MAIL_PORT=2525
MAIL_USERNAME=
MAIL_PASSWORD=
MAIL_FROM_ADDRESS=hello@example.com
# MAIL_FROM_NAME=  # Optional; defaults to APP_NAME in Laravel.
```

### Production email verification, recovery and invitations

```dotenv
# Production email verification and recovery: exact HTTPS APP_URL and configured SMTP.
ACCOUNT_EMAIL_VERIFICATION_ENABLED=false
ACCOUNT_PASSWORD_RECOVERY_ENABLED=false
# Both use the shared MAIL_MAILER.
```

### Web Push

```dotenv
# Production Web Push. Keep the private key secret; use independent preview keys.
WEB_PUSH_ENABLED=false
WEB_PUSH_VAPID_PUBLIC_KEY=
WEB_PUSH_VAPID_PRIVATE_KEY=
WEB_PUSH_VAPID_SUBJECT=
```

### Production Reverb

```dotenv
# Optional production Reverb inside compose.yaml. Leave the profile blank for dev.
# To enable, set COMPOSE_PROFILES=realtime and fill all three Reverb values.
COMPOSE_PROFILES=
# APP_URL must be the exact HTTPS origin without a trailing slash. Only the key is public.
REVERB_APP_ID=
REVERB_APP_KEY=
REVERB_APP_SECRET=
```

### Development server, logging and PostgreSQL inspection

```dotenv
# Development override only: local build, host loopback PostgreSQL and host-readable logs.
DEV_LOG_LEVEL=info
DEV_LOG_DAILY_DAYS=7
PORTAL_DB_PORT=15432
```

### Feature settings in development

Use the same `AUTH_*` and `WEB_PUSH_*` blocks above in your private development
env file, with dev-only keys and a disposable database. No plaintext external
mail is enabled by the dev override. For the browser proxy, Compose sets
`VITE_API_PROXY_TARGET` internally; standalone Vite can set it in `web/.env`.
`VITE_SUPPORT_EMAIL` is public. Dev Compose can pass it into Vite; a built
production web image does not read it at runtime.

### Browser policy at the TLS edge

The production web image sends an enforced Content Security Policy on the
portal document. Preserve it through the HTTPS reverse proxy. Compiled
scripts, fonts, install metadata and the service worker are same-origin.
Inline styles remain permitted for the boot shell and interactive
components, but inline scripts are not. When realtime is enabled, only the
configured canonical WSS origin is added to the connection policy.

Terminate TLS at the public edge, redirect HTTP before it reaches the app,
overwrite the forwarded scheme as documented above, and validate certificate
trust and hostname. Configure HSTS at that HTTPS edge once the public host is
HTTPS-only; the private HTTP hop does not set HSTS. Before release, check both
the configured prefix (if any) and the root-mode shell, offline/install
metadata, lazy routes, and private WebSocket subscriptions with no CSP errors.
