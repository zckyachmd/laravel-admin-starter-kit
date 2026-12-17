# Laravel Portal Starter Kit

A greenfield starter kit for administrative portals. A Laravel PHP backend and a React + TypeScript frontend in one repository, origin and release. No application data is migrated. Not a CMS, tenant platform, or production-ready application yet.

## Local baseline

Prerequisites: use PHP 8.5 or newer and the Node version in [the baseline](docs/architecture.md) and the checked-in locks. Composer and npm are required. Use a new SQLite file for the standalone smoke test. Docker development uses PostgreSQL; production uses an external database selected through Laravel configuration. See [Docker setup](docs/development/docker.md) for the driver and verification matrix. Do not point these steps at an existing project or database.

```sh
composer --working-dir=api install --no-interaction
npm ci --prefix web
npm --prefix web run api:check
npm --prefix web run typecheck
npm --prefix web run test
./scripts/build-local.sh
cd api
test -f .env || { cp .env.example .env && php artisan key:generate; }
test -f database/database.sqlite || touch database/database.sqlite
DB_CONNECTION=sqlite DB_DATABASE="$PWD/database/database.sqlite" php artisan app:install
php artisan test
cd ..
DB_CONNECTION=sqlite DB_DATABASE="$PWD/api/database/database.sqlite" sh scripts/serve-local.sh
```

Install runs migrations, calls the default seeder, provisions the first administrator, and reconciles the [access catalog](api/README.md#access-catalog). Use `app:install --demo` only in an isolated local or testing database to also create [demo fixtures](docs/development/users-demo.md).

Open `http://127.0.0.1:19014/login` to sign in as the newly provisioned admin. The dashboard and profile updates require an active admin session. `/up` and `/api/v1/health` report liveness without exposing account data. For frontend iteration, the loopback Vite server proxies `/api` to Laravel on port 19014. Verify sessions and protected page loads via the built, same-origin local web gateway before review. Plain `php artisan serve` is API-only; use `sh scripts/serve-local.sh` for the full app. Do not run Vite’s development server in production. See [portal URL configuration](docs/development/http-routing.md#urls) to change the protected page prefix without changing API URLs.

## Documentation

- [Architecture and source ownership](docs/architecture.md)
- [Decisions and tradeoffs](docs/adr/0001-greenfield-portal-first.md)
- [Developer playbook](docs/development/feature-playbook.md)
- [Product design baseline](DESIGN.md)
- [Visual baseline and review checklist](docs/design/visual-parity.md)
- [Web styling and copy ownership](docs/design/web-styling.md)
- [Environment files and separate API/web development](docs/development/environment.md)
- [Feature phases and status](docs/features/scope.md)
- [Admin user guide](docs/guides/portal.md)
- [Test layout and commands](docs/development/testing.md)
- [Verification and release](docs/operations/release.md)
- [AI working rules](AGENTS.md) and [OpenAPI](contracts/openapi/v1.yaml)

MIT for original starter-kit code. Third-party dependencies retain their own licenses. See [notices for adapted code](docs/licenses/README.md). No publication or remote is required for local development.

## Docker

The default Compose file pulls matching, prebuilt production images. Local
development builds locally with an explicit Vite hot-reload override. See [Docker setup](docs/development/docker.md).
