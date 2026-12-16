# Verification and release

- Reproduce installs from both locks, audit the dependency trees, check Composer platform requirements and test build/HTTP health on loopback. Record environment, explicit test commands and verified statuses.
- SQLite validates only the local smoke flow. Run MySQL 8.4 migration and concurrency tests before claiming deployment readiness. Use disposable environments; never run restore or test setup against live databases.
- Production artifact includes matching PHP API code, static React entry and hashed assets. Publish only api/public and keep env, storage and private artifacts outside the web root. APP_DEBUG=false, TLS, scoped credentials, backups and health are required. Validate known assets and real 404s before routing traffic.
- If a release is unhealthy, roll back code and assets together if the DB schema is compatible. DB restore is a distinct approval-gated operation. Keep worker jobs and migration compatibility in the rollback plan.
- Report vulnerability advisories with package/version and remediation; audits are scoped evidence, never a security guarantee.

## Production container release

Run `./scripts/check-compose.sh` with Docker Compose v2 and Python 3. It
renders production and development, verifies that production cannot build and
requires both registry refs, verifies that dev keeps bind mounts and local
build targets, and checks the optional private Reverb overlay. It does not run Docker services or prove image availability.

After QA, publish both image targets from the same reviewed commit using your
release pipeline. No repository workflow publishes container images. Record
the Git revision, both immutable digests, and image-based smoke evidence.
See [Docker deployment](../development/docker.md#production-deployment) for
pull, install, and rollback guidance.


## Existing installations: schema and worker cutover

1. Preflight backups, current migration state, locked installation mode and the exact candidate image pair. Put the workspace in maintenance and stop all writers and queue producers (HTTP, scheduler and other producers). Keep the prior worker image available until drain is verified.
2. Under the **prior release**, finish ready, delayed, and reserved notifications, realtime and Web Push jobs, including inbox continuations. Resolve or retire retryable failures whose serialized job or enum class changes; keep a private record and do not retry them under the candidate. Confirm the three affected queues are empty. See [notification worker cutover](../development/notification-delivery.md#job-class-and-dispatch-table-cutover).
3. Stop the old workers, then run the candidate API image as a one-off process against the backed-up database, without starting candidate API/web/worker service containers. Apply pending migrations, including `000071` when upgrading to per-installation notification delivery. It replaces the account-wide alert column, so old workers and old browser bundles must not keep using the former contract. Keep the DB service running. Rebuild config/event/route caches from the candidate where used. Check mode, tables, row counts, memberships, foreign keys, checkpoint rows, and admin access. Schema and traffic must not be switched independently.
4. Start the matched API, worker and web images (and Reverb if using the [optional overlay](../development/docker.md#optional-production-realtime)), run health/contract/auth and notification smoke tests, then reopen producers and traffic. Do not reset the volume. If reversing, pause intake, drain candidate jobs under the candidate, and approve compatible schema rollback or restore before starting old code; never swap workers with the other class version still queued.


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

The directory smoke expects a guest to receive HTTP 401 from `GET /api/v1/users` and the same data-free build entry from `GET /users` as an admin receives. React checks the session and redirects to sign-in; the API must reject unauthorized callers. With the surviving admin session, it compares the HTML entry to the built shell and checks the directory API for both fixtures, the exact OpenAPI fields, name ordering, literal percent and underscore searches, case-insensitive email matching, both status filters, and pagination. Successful directory API responses must include `Cache-Control: private, no-store`.

The status smoke follows the current OpenAPI contract. It expects HTTP 409 when the admin tries to deactivate their own account through `PATCH /api/v1/users/{user}/status`. It activates the sample member, verifies the returned record and both directory filters, and signs in as the member with a separate cookie jar. The admin-only session endpoint returns HTTP 403 for the signed-in member. The admin then deactivates the member and checks the record and filters again. The previous member session must now receive HTTP 401, and a fresh sign-in with the same credentials must receive HTTP 422. After reactivation, replaying the original member cookies must still return HTTP 401, while the admin session must return HTTP 200.

The preferences smoke checks `GET` and `PUT /api/v1/account/preferences` with the same disposable accounts. It expects guest requests to receive HTTP 401 and requests from the signed-in, enabled non-admin to receive HTTP 403. As the admin, it verifies the English and system-theme defaults, HTTP 419 for a missing or invalid CSRF header, and HTTP 422 with field errors for missing or unsupported values. It saves Indonesian and dark theme, signs out and back in, and checks the saved pair again after the non-admin’s denied requests.

The script reports check results without printing fixture values, cookies or account response bodies. It exits nonzero on failure and cleans up the server, cookie jars and temporary database on exit. Installed dependencies and ignored build output remain in the worktree.

Record the candidate commit, runtime versions and any failed or skipped checks. Record MySQL 8.4 migrations and concurrency, browser coverage, and dependency audits from separate runs.

See [baseline evidence](baseline-evidence.md) for current checked results and measured gaps.

## Local artifact rollback rehearsal

The [recorded A → B → A rehearsal](baseline-evidence.md#session-issuance-and-artifact-rollback--2026-12-14) predates static Portal hosting. Record a new compatible pair with distinguishable build output and the current gateway.

- [ ] **Isolate the run.** Use two clean disposable checkouts and a private temporary directory. Start with a clean process environment and an explicit toolchain on `PATH`. Exclude `.env` files, inherited service URLs and credentials, and prebuilt Laravel caches. Set `APP_ENV=local`, `APP_DEBUG=false`, a fresh throwaway `APP_KEY`, array session/cache/mail drivers and `QUEUE_CONNECTION=sync`. Use only SQLite with an absolute temporary `DB_DATABASE` and no `DB_URL`. Start no queue workers or schedulers and connect to no live database or services.
- [ ] **Build each artifact once.** From each checkout root, use the lockfile install commands above and run `./scripts/build-local.sh`. Keep each checkout’s PHP and `api/vendor`, and complete `api/public/portal-assets/` entry, manifest and asset tree together. Record both full commit IDs and the SHA-256 of the built entry, manifest and each asset by relative path. Keep the original A for the last pass.
- [ ] **Prepare one data fixture.** With B, run `php artisan migrate --no-interaction` from `api` against the fresh SQLite file. Insert one synthetic `users` row with a reserved `.test` email, a fixed sample name and a throwaway password hash. Close the writer, make the file read-only and record its SHA-256. Use that same file for all three passes.
- [ ] **Serve A, B, then the original A.** From each artifact root run `PORT=<port> sh scripts/serve-local.sh`, reusing one free port and stopping the previous process before each switch. Bypass proxies and client caches. On every pass, require HTTP 302 from `/` to the configured Portal sign-in page, then HTTP 200 from that page, `/up`, `/api/v1/health` and every emitted asset. Compare the served entry with that artifact’s built HTML, check the public capability response against the intended prefix, and match asset references with the manifest, confirm that referenced assets match its bytes, check the shell’s private/no-store cache directives, and check that the API health body is `{"data":{"status":"ok"}}`. Require HTTP 404 from `/api/v1/unknown`, `/client/index.html` and a deliberately absent path under `/portal-assets/assets/`.
- [ ] **Verify and record.** On each pass, use Laravel’s DB connection (for example via `php artisan tinker`) in the active artifact to read the synthetic row by email and assert its expected name. Recheck the SQLite SHA-256 against the pre-switch hash. Record the runtime versions, commands, per-pass HTTP statuses, shell and asset hashes, and sentinel result. Pass only if B’s shell or asset manifest differs from A’s, final A matches the original A in full, and all checks pass. Record failures and skipped checks, omit keys and fixture values, and stop the server and remove disposable data when finished.

The rehearsal demonstrates a local artifact switch with one compatible fixture. Production deployment and traffic cutover, worker restarts and in-flight jobs, production caches, MySQL compatibility, and migration rollback or database recovery require separate verification.

## Open-source handoff gate

- [ ] Start from a clean, QA-approved commit. Review its entire tracked tree for secrets, personal data, private URLs, test evidence, generated assets and nonredistributable material. Exclude environment files, credentials, personal browser profiles and deployment fixtures.
- [ ] Review the Git history actually going public: branch and tag reachability, historical blobs, commit messages and author/committer identities. Do not publish private development history by default. For a one-commit public handoff, build it from the exact reviewed tracked tree in a separate repository, verify its tree hash against the approved commit, and confirm that it has one root commit, no additional refs, and an approved public author/committer identity. The public commit hash will differ; leave the original checkout and history intact. Recheck all gates if the reviewed tree changes.
- [ ] Verify that the MIT license covers the original material intended for handoff. Review third-party code, dependencies and shipped assets for applicable licenses, attribution, notices and redistribution terms. Resolve findings without reproducing sensitive values.
- [ ] Rehearse installation using only the proposed public files and documented defaults. Check the README commands, migration/seed behavior, production build, and a fresh Portal login. Published instructions must distinguish default-off features from deployed services and identify which login and recovery flows have been verified on a deployment-shaped environment.
- [ ] Confirm the repository owner, name and public visibility before the first push. Push only the reviewed branch, not all refs or tags. Afterwards, compare the remote default branch's tree to the approved tree and check that the README and license are accessible without authentication. A public source handoff is not a production deployment.

## Disposable MySQL verification

On a development host with MySQL 8.4 binaries and PHP with PDO MySQL, run
`MYSQL_BIN_DIR=/path/to/mysql-8.4/bin ./scripts/check-mysql-local.sh` from a
disposable worktree with dependencies installed and no `api/.env`. The script
requires an unprivileged account, creates an isolated socket-only server and
temporary schema, and cleans them up. It never reads an existing MySQL database
or uses a shared port. An optional PHPUnit filter can select one fresh installer
test; run separate invocations for fresh-install tests.

For recovery steps and the disposable restore drill, see [Backup and restore](restore.md).


### Create-only database baseline

Fresh installs use the single default application migration. Its PHP definitions
under `api/database/baseline` create only the final tables, with Teams chosen
before install. `app:install` remains responsible for data, credentials and access
catalog seeding. Never use `migrate:fresh` on an existing database.

Before moving an existing install to this release, stop old writers and take a
verified paired application/database backup. From the old release, complete all
migrations through 000072 with the recorded Teams mode. The unchanged historical
sequence is kept under `api/database/legacy-migrations` for upgrade verification.
If the paired previous release is unavailable, only a reviewed operator upgrade
may run `php artisan migrate --path=database/legacy-migrations --force` against a
verified backup copy first. Never run this historical path on a database that
already has the new baseline marker.

Then run the normal forward migration on the new release. It checks the full
legacy ledger, persistent Teams mode, tables, indexed keys and foreign keys
before Laravel records the new baseline marker. Automatic adoption is supported
for the starter kit's standard Spatie table and pivot names. Derived apps with
custom names should keep their reviewed migration path. Generated foreign-key
names may differ after historical table renames; compatibility is defined by
columns, targets, and update/delete behavior, not these generated names.
Adoption creates no application
tables and does not copy, alter or delete rows. Historic archive tables retained
by the prior migration chain remain untouched. A partial legacy install or an
interrupted fresh MySQL creation fails closed instead of pretending to be
complete; complete the prior release on a verified copy or restore the paired
backup. Baseline rollback is deliberately unsupported.
