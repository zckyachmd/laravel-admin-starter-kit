# Environment files

| Run mode | Template | Private file |
| --- | --- | --- |
| Root Docker Compose wrapper | `.env.example` | Root `.env`, or a dedicated `.env.compose.dev` or `.env.compose.prod` selected with `--env-file` |
| Laravel API on the host | `api/.env.example` | `api/.env` |
| Vite on the host | `web/.env.example` | `web/.env` (optional overrides) |

The files do not replace each other. Compose reads the root file to configure
its services; the production image does not copy private environment files.
Do not commit credentials or copy deployment secrets into the web directory.

## Docker wrapper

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
first terminal, set up Laravel:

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
The public `VITE_APP_VERSION` and `VITE_SUPPORT_EMAIL` values can be baked
into the frontend at build time; never use `VITE_*` for secrets. Auth and
realtime capabilities still come from the API. For a production-style
local check, follow the [root README](../../README.md) to build and serve the
whole app from one loopback port instead of running the development server.
