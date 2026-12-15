# Docker Compose

`compose.yaml` runs the production build: Nginx serves the compiled React Portal,
and Laravel serves only the API and health checks via PHP-FPM. Both share one
origin. MySQL is not published. Only Nginx's HTTP port is bound to loopback.

The shared image stages live in `docker/Dockerfile`, with service-specific
configuration in `docker/php/` and `docker/nginx/`. Compose builds from the
repository root in both modes, so the build can read `api/` and `web/`.

## Development (explicit override)

Use Docker Desktop with Linux containers. On Windows, run these commands in
Git Bash or WSL 2. A checkout inside the WSL filesystem usually gives better file
watching than a Windows-mounted path. Use a distinct Compose project name from
production so the volumes and database never overlap.

```sh
cp .env.example .env.compose.dev
docker run --rm php:8.4-cli-bookworm php -r 'echo "base64:".base64_encode(random_bytes(32)).PHP_EOL;'
```

Put the generated value in `APP_KEY` in `.env.compose.dev`, set
`APP_URL=http://localhost:19014`, and choose distinct random values for
`DB_PASSWORD` and `DB_ROOT_PASSWORD`. Keep that file private. If using another
port, change both `PORTAL_PORT` and `APP_URL`.

```sh
docker compose --env-file .env.compose.dev -p starter-dev -f compose.yaml -f compose.dev.yaml up --build --wait --wait-timeout 360
```

Wait for `up` to succeed before starting the installer. The dev health checks
wait for Composer and npm installs, then check that Vite can reach Laravel.
If startup fails, inspect `logs api web` with the same Compose options.

Run the installer (then open
[http://localhost:19014/portal/login](http://localhost:19014/portal/login)):

```sh
docker compose --env-file .env.compose.dev -p starter-dev -f compose.yaml -f compose.dev.yaml exec api php artisan app:install
```

The first install prompts for the initial admin in an interactive terminal;
do not pass `-T`. If Git Bash reports that its input is not a TTY, use WSL 2
for this command.

Edit files in `api/` and `web/` on your host while the containers are running.
Laravel sees PHP changes on the next request. Vite applies React Fast Refresh
for compatible component edits and reloads the page when necessary. The
browser keeps using the same origin for `/api`. No Docker rebuild or container
restart is needed for source edits.

Vite polls mounted files by default because Windows/Docker Desktop may not
forward file-change notifications. To reduce file watching on hosts that
reliably forward notifications, set `VITE_DEV_POLLING=false` in the Compose
env file and recreate only the web service. For changes to `composer.lock`
or `package-lock.json`, restart the corresponding service to reinstall
dependencies into its named volume. Rebuild only after image/extension
changes. Database data survives restarts; do not use `down -v` unless you
intend to delete it.

## Production build

Copy the [root template](../../.env.example) to `.env.compose.prod` and set
independent credentials. Set `APP_URL` to the canonical HTTPS origin and keep a durable copy
of `APP_KEY`. Use the base file only:

```sh
docker compose --env-file .env.compose.prod -p starter-prod up -d --build
docker compose --env-file .env.compose.prod -p starter-prod exec api php artisan app:install --force
```

For established installations, follow the [release runbook](../operations/release.md)
for backed-up migrations and catalog synchronization. Never reset the database
or delete its volume to upgrade. Back up both named data volumes and the deployment
key. Do not run separate dev/prod projects on the same host port.

Put an HTTPS reverse proxy on the same host in front of the loopback HTTP port.
Preserve the original Host and **overwrite** `X-Forwarded-Proto` with the
connection scheme. Do not publish PHP-FPM or MySQL, or expose the loopback
backend to untrusted clients. Production enables secure cookies and keeps
`APP_DEBUG` off. This Compose recipe uses the default `/portal` path; if you
change it, change both the Nginx routes and Laravel config together.

Email recovery is not enabled by default. For an operator-managed mail
deployment, add only the required Laravel mail/recovery variables to the API
via a deployment-specific override (do not pass MySQL root credentials).
Run a supervised `php artisan queue:work database` process from the same API
image and environment, following the recovery and release runbooks.
