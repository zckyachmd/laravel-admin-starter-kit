# Verification and release

- Reproduce installs from both locks, audit the dependency trees, check Composer platform requirements and test build/HTTP health on loopback. Record environment, explicit test commands and verified statuses.
- SQLite validates only the local smoke flow. Run MySQL 8.4 migration and concurrency tests before claiming deployment readiness. Use disposable environments; never run restore or test setup against live databases.
- Production artifact includes matching PHP code, private HTML entry and hashed static assets. Publish only api/public and keep env, storage and private artifacts outside the web root. APP_DEBUG=false, TLS, scoped credentials, backups and health are required. Validate known assets and real 404s before routing traffic.
- If a release is unhealthy, roll back code and assets together if the DB schema is compatible. DB restore is a distinct approval-gated operation. Keep worker jobs and migration compatibility in the rollback plan.
- Report vulnerability advisories with package/version and remediation; audits are scoped evidence, never a security guarantee.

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

The smoke creates one fictional admin in the temporary SQLite database. It signs in using a cookie jar and the server-issued CSRF token, updates the display name through `PATCH /api/v1/account/profile`, and reads `GET /api/v1/identity/session` to verify the saved name and original email. It signs out and repeats the profile request with a valid CSRF token, expecting HTTP 401.

The smoke signs the same admin in through two independent cookie jars and verifies that both sessions are active. It changes the password through `PUT /api/v1/account/password` using the first jar and expects HTTP 204. Separate session requests with each jar must return HTTP 401 and the old password must be rejected before the smoke signs in with the replacement password and verifies the new session.

The script reports check results without printing fixture values, cookies or account response bodies. It exits nonzero on failure and cleans up the server, cookie jars and temporary database on exit. Installed dependencies and ignored build output remain in the worktree.

Record the candidate commit, runtime versions and any failed or skipped checks. Record MySQL 8.4 migrations and concurrency, browser coverage, and dependency audits from separate runs.

See [baseline evidence](baseline-evidence.md) for current checked results and measured gaps.
