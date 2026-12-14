# Verification and release

- Reproduce installs from both locks, audit the dependency trees, check Composer platform requirements and test build/HTTP health on loopback. Record environment, explicit test commands and verified statuses.
- SQLite validates only the local smoke flow. Run MySQL 8.4 migration and concurrency tests before claiming deployment readiness. Use disposable environments; never run restore or test setup against live databases.
- Production artifact includes matching PHP code, private HTML entry and hashed static assets. Publish only api/public and keep env, storage and private artifacts outside the web root. APP_DEBUG=false, TLS, scoped credentials, backups and health are required. Validate known assets and real 404s before routing traffic.
- If a release is unhealthy, roll back code and assets together if the DB schema is compatible. DB restore is a distinct approval-gated operation. Keep worker jobs and migration compatibility in the rollback plan.
- Report vulnerability advisories with package/version and remediation; audits are scoped evidence, never a security guarantee.

## Installer concurrency

`php artisan app:install` acquires a file lock before migrations, including when the default cache uses the database. A second invocation using the same configured file lock directory exits with status `1` and reports that the installer is already running. Wait for the first process to finish before retrying. Laravel's default lock expires one hour after acquisition if it is still held.

For a database shared by multiple hosts, designate a single installer host and run all installation attempts from the same checkout and configured app storage. Invocations using different file lock directories can run concurrently.

## Independent local check

Run from the repository root in a disposable worktree at the candidate commit, without `api/.env` or `api/.env.testing`. Select a compatible PHP CLI with PDO SQLite and the exact Node version in `web/.nvmrc`. Composer, npm and curl must be available.

```sh
composer --working-dir=api install --no-interaction --no-scripts
npm ci --prefix web --no-audit
git rev-parse HEAD
./scripts/check-local.sh
```

The script prints the actual PHP, Composer, Node and npm versions, enforces the Node pin and checks Composer's installed platform requirements. It runs PHPUnit with the repository's in-memory SQLite test settings, migrates a fresh temporary SQLite file, checks OpenAPI type drift, runs Vitest and TypeScript, and builds the same-origin release assets.

The HTTP smoke starts PHP on an OS-assigned loopback port. It compares the served shell and referenced hashed JavaScript to the fresh build, checks `/up` and the public-safe health payload, and expects 404 from `/api/v1/unknown`.

The smoke creates a fictional active admin and a disabled sample account in the temporary SQLite database. It signs in as the admin using a cookie jar and the server-issued CSRF token, updates the display name through `PATCH /api/v1/account/profile`, and reads `GET /api/v1/auth/session` to verify the saved name and original email. It signs out and repeats the profile request with a valid CSRF token, expecting HTTP 401.

The smoke signs the same admin in through two independent cookie jars and verifies that both sessions are active. It changes the password through `PUT /api/v1/account/password` using the first jar and expects HTTP 204. Separate session requests with each jar must return HTTP 401 and the old password must be rejected. It then signs in with the replacement password through two fresh, independent cookie jars and verifies both sessions.

Using the first fresh jar, the smoke calls `GET /api/v1/account/sessions` and checks for two entries with only the fields defined in OpenAPI. The current entry comes first and has a null selector. The other entry supplies an opaque selector. The smoke sends that selector and the server-issued CSRF header through `POST /api/v1/account/sessions/revoke` and expects HTTP 204. It checks that `GET /api/v1/auth/session` returns 401 with the revoked jar and 200 with the first jar.

The directory smoke expects a guest to receive HTTP 401 from `GET /api/v1/admin/users` and a redirect to sign-in from `GET /admin/users`. It checks those responses for fixture details and the built shell's script reference. With the surviving admin session, it compares the HTML entry to the built shell and checks the directory API for both fixtures, the exact OpenAPI fields, name ordering, literal percent and underscore searches, case-insensitive email matching, both status filters, and pagination. Successful directory API responses must include `Cache-Control: private, no-store`.

The status smoke follows the OpenAPI contract at `eece853`. It expects HTTP 409 when the admin tries to deactivate their own account through `PATCH /api/v1/admin/users/{user}/status`. It activates the sample member, verifies the returned record and both directory filters, and signs in as the member with a separate cookie jar. The admin-only session endpoint returns HTTP 403 for the signed-in member. The admin then deactivates the member and checks the record and filters again. The previous member session must now receive HTTP 401, and a fresh sign-in with the same credentials must receive HTTP 422. After reactivation, replaying the original member cookies must still return HTTP 401, while the admin session must return HTTP 200.

The preferences smoke checks `GET` and `PUT /api/v1/account/preferences` with the same disposable accounts. It expects guest requests to receive HTTP 401 and requests from the signed-in, enabled non-admin to receive HTTP 403. As the admin, it verifies the English and system-theme defaults, HTTP 419 for a missing or invalid CSRF header, and HTTP 422 with field errors for missing or unsupported values. It saves Indonesian and dark theme, signs out and back in, and checks the saved pair again after the non-admin’s denied requests.

The script reports check results without printing fixture values, cookies or account response bodies. It exits nonzero on failure and cleans up the server, cookie jars and temporary database on exit. Installed dependencies and ignored build output remain in the worktree.

Record the candidate commit, runtime versions and any failed or skipped checks. Record MySQL 8.4 migrations and concurrency, browser coverage, and dependency audits from separate runs.

See [baseline evidence](baseline-evidence.md) for current checked results and measured gaps.

## Disposable MySQL verification

On a development host with MySQL 8.4 binaries and PHP with PDO MySQL, run
`MYSQL_BIN_DIR=/path/to/mysql-8.4/bin ./scripts/check-mysql-local.sh` from a
disposable worktree with dependencies installed and no `api/.env`. The script
requires an unprivileged account, creates an isolated socket-only server and
temporary schema, and cleans them up. It never reads an existing MySQL database
or uses a shared port. An optional PHPUnit filter can select one fresh installer
test; run separate invocations for fresh-install tests.

For recovery steps and the disposable restore drill, see [Backup and restore](restore.md).
