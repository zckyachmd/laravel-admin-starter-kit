# Verification and release

- Reproduce installs from both locks, audit the dependency trees, check Composer platform requirements and test build/HTTP health on loopback. Record environment, explicit test commands and verified statuses.
- SQLite validates only the local smoke flow. Run the disposable PostgreSQL 17 database/restore checks and test the selected production engine before claiming deployment readiness. Use disposable environments; never run restore or test setup against live databases.
- Production artifact includes matching PHP API code, static React entry and hashed assets. Publish only api/public and keep env, storage and private artifacts outside the web root. APP_DEBUG=false, TLS, scoped credentials, backups and health are required. Validate known assets and real 404s before routing traffic.
- If a release is unhealthy, roll back code and assets together if the DB schema is compatible. DB restore is a distinct approval-gated operation. Keep worker jobs and migration compatibility in the rollback plan.
- Report vulnerability advisories with package/version and remediation; audits are scoped evidence, never a security guarantee.

## Production container release

Run `./scripts/check-compose.sh` with Docker Compose v2 and Python 3. It
renders production and development, verifies that production cannot build and
requires both registry refs, verifies that dev keeps bind mounts and local
build targets, and checks the optional private Reverb profile. It does not run Docker services or prove image availability.

Run QA locally or in your release system. Use the locked dependencies,
static and contract checks, compiled Chromium and desktop WebKit smoke, and
disposable PostgreSQL test/restore. These checks publish and deploy nothing.

After QA, build both image targets from the same reviewed, clean commit with
`--build-arg RELEASE_REVISION=<full-reviewed-sha>`. No repository workflow
publishes container images. Record the full revision, both immutable OCI image
references, target platforms, and the independently approved signer and trust
root for the release system. Obtain these expectations from the reviewed release
record, not from the image, its labels, or the accompanying download.

After cryptographic verification, pull the exact refs for the platform you intend
to run, then double-check the installed pair locally:

```sh
python3 scripts/check-release-images.py "$release_sha" "$api_image_digest_ref" "$web_image_digest_ref" \
  --platform "$deploy_platform"
```

This offline Docker inspection checks only the requested refs, distinct digests,
component/revision labels and the selected platform. Labels are self-reported
and can be forged; a pass here is not a release approval.

### Verify signed release evidence

Require the chosen release system to publish signed [SLSA v1 build
provenance](https://slsa.dev/spec/v1.2/build-provenance) and an in-toto SPDX or
CycloneDX SBOM attestation for both exact image digests. Verify the cryptographic
signature, approved identity or key, subject digest, expected predicate type and
source repository/full reviewed revision. The signature must cover the
attestation; a signed image plus a separate unsigned SBOM is not enough. Check
that the verified provenance binds the expected builder/build type and the
actual resolved source revision, and that the verified SBOM covers application
and OS dependencies and passes the organization's advisory policy. A signature
alone does not prove policy compliance or the absence of CVEs.

Use the verifier for your release system. For example, [Cosign verifies in-toto
attestations](https://docs.sigstore.dev/cosign/verifying/attestation/) using a
pinned public key, or exact certificate identity and OIDC issuer. Require
`--check-claims=true` and have the approved `--policy` bind the expected builder,
build type, source URI and reviewed Git revision (`gitCommit` in resolved
dependencies); verify the SBOM separately with its exact `--type` predicate URI.
Do not disable claim, signature, transparency, or TLS checks. Provision a
supported verifier and trusted key separately; these scripts install nothing.

For a producer that already emits GitHub Artifact Attestations, the [GitHub CLI
verifier](https://cli.github.com/manual/gh_attestation_verify) is another option,
not a requirement. The example below verifies existing **local** bundles using a
locally pinned trust root. For each component, the `blob` must contain the exact
raw OCI manifest or index bytes for the reviewed digest (for an OCI layout, the
matching `blobs/sha256/<digest>` file), not a reserialized JSON document, Docker
tar archive, or image configuration. `source_repo`, `approved_signer_workflow`,
`approved_signer_sha`, `release_sha`, `sbom_predicate` and `trusted_root` are
operator-selected policy values, not values copied from the bundle. Verify both
components or stop:

```sh
verify_release_evidence() (
  set -eu
  ref=$1 blob=$2 provenance_bundle=$3 sbom_bundle=$4
  expected_digest=${ref##*@sha256:}
  actual_digest=$(python3 -c 'import hashlib, pathlib, sys; print(hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest())' "$blob")
  if [ "$expected_digest" != "$actual_digest" ] || [ "$ref" = "$expected_digest" ]; then
    printf '%s\n' 'Local OCI blob does not match the reviewed image digest.' >&2
    exit 1
  fi
  for evidence_type in provenance sbom; do
    case "$evidence_type" in
      provenance) predicate=https://slsa.dev/provenance/v1; bundle=$provenance_bundle ;;
      sbom) predicate=$sbom_predicate; bundle=$sbom_bundle ;;
    esac
    gh attestation verify "$blob" --bundle "$bundle" --custom-trusted-root "$trusted_root" \
      --repo "$source_repo" --source-digest "$release_sha" --signer-workflow "$approved_signer_workflow" \
      --signer-digest "$approved_signer_sha" --predicate-type "$predicate"
  done
)

verify_release_evidence "$api_image_digest_ref" "$api_blob" "$api_provenance_bundle" "$api_sbom_bundle" &&
verify_release_evidence "$web_image_digest_ref" "$web_blob" "$web_provenance_bundle" "$web_sbom_bundle"
```

A signed OCI index is not proof that every child has an SBOM. Where the builder
attests platform manifests rather than the index (or its SBOM is per platform),
verify the signed index, confirm each approved child digest belongs to it, and
repeat the provenance/SBOM check for every platform you deploy. Test the exact
`linux/amd64` and `linux/arm64` platform images you claim to support. Run and
record the verification result for each component/platform before staging; if
the producer, root, signature, bundle, policy evidence or tested platform is
missing, do not mark the release ready.

### Base image pinning readiness

Build bases and development tools still use version tags in places. Language
lockfiles make dependency resolution repeatable but do not lock the base OS,
package repositories, build timestamps, or network downloads. To pin, resolve
the reviewed **manifest-list** digest from the official publisher for each exact
tag, confirm the two target platform manifests are present, inspect dependency
and OS changes, and update `FROM name:tag@sha256:…` in a reviewed change. Run the
clean builds, advisory checks, and disposable staging smoke for both platforms
before adopting the pins. Record the tested digests and schedule new digest
reviews for security fixes rather than letting the pins freeze an obsolete OS.
Do not infer byte-for-byte reproducibility from digest pinning; compare clean
independent builds under controlled inputs if that is a requirement. See
[Docker's image pinning guidance](https://docs.docker.com/build/building/best-practices/#pin-base-image-versions).

### Before routing production traffic

- Use a staging database matching the chosen external production driver,
  version and TLS configuration. Verify backups and an isolated restore.
  Do not point the fresh-install command at old schemas or existing MySQL
  data; any engine conversion needs a reviewed migration and rollback plan.
- Run private `php artisan app:ready --security` in the candidate API
  container after installation. It checks schema, access catalog, database
  queue storage, and effective rate-limit store configuration, without putting
  data on the queue or writing counters. This does not prove shared counters,
  external Redis reachability, valid proxy identity or production readiness.
  Keep public liveness data-free.
- Verify the [production ingress](../development/docker.md#production-deployment)
  in an isolated candidate stack. Two distinct clients behind the approved
  proxy must keep independent source identities; only a trusted peer's
  overwritten forwarding headers may affect address and scheme. Verify the
  multi-process rate limiter uses the same backend and namespace. Confirm
  observed addresses and load baselines before changing budgets.
- Record recovery paths for temporary cache, queue and collector outages.
  These checks are operator-owned: the app cannot confirm an active
  scheduler, alert recipient or collector. Rehearse them against a
  disposable environment and confirm telemetry resumes after recovery.
- Start the candidate worker and confirm a harmless staging job is consumed,
  then verify notification, Web Push or private WSS separately if enabled.
  Catalog/queue-table readiness does not prove a worker process is running.
- Exercise login/account flows, manifest and logout on Chrome and desktop
  WebKit. Verify installed Home Screen PWA safe areas, foreground/background
  delivery, offline reconnect and upgrade on a physical iPhone separately.
  A desktop WebKit engine with a touch viewport is not iOS.
- Record results without logs that contain credentials, raw payloads or
  private account data. See [Docker deployment](../development/docker.md#production-deployment)
  for candidate startup and rollback steps.


## Earlier installations

This migration set targets fresh databases. Keep an older database paired with
its original application revision and a verified backup. Do not point this
release's migrate command at that database. Plan any data migration separately;
do not mix workers or browser builds across incompatible releases.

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

The preferences smoke checks `GET` and `PUT /api/v1/account/preferences` with the same disposable accounts. It expects guest requests to receive HTTP 401 and requests from the signed-in, enabled non-admin to receive HTTP 403. As the admin, it verifies the English and system-theme defaults with a matching `X-Expected-Account`, HTTP 409 for a missing account header, HTTP 419 for a missing or invalid CSRF header, and HTTP 422 with field errors for missing or unsupported values. It saves Indonesian and dark theme, signs out and back in, and checks the saved pair again after the non-admin’s denied requests.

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

## Disposable database verification

PostgreSQL 17 is the default Compose development engine. From a disposable
checkout with PHP PDO PostgreSQL and Docker, run:

```sh
docker pull postgres:17-alpine
./scripts/check-postgres-local.sh
./scripts/check-postgres-restore.sh
```

The scripts use isolated synthetic schemas and never connect to live
infrastructure. Production can use another supported Laravel database
driver; the MySQL 8.4 native lane below remains an optional parity check.



On a development host with MySQL 8.4 binaries and PHP with PDO MySQL, run
`MYSQL_BIN_DIR=/path/to/mysql-8.4/bin ./scripts/check-mysql-local.sh` from a
disposable worktree with dependencies installed and no `api/.env`. The script
requires an unprivileged account, creates an isolated socket-only server and
temporary schema, and cleans them up. It never reads an existing MySQL database
or uses a shared port. An optional PHPUnit filter can select one fresh installer
test; run separate invocations for fresh-install tests.

For recovery steps and the disposable restore drill, see [Backup and restore](restore.md).


### Fresh-install migrations

The default migrations are native Laravel PHP create-table migrations for
**new, empty databases only**, with Teams chosen before install. Run
`php artisan app:install` to migrate and seed a new database. Rerunning it on a
database already installed by this migration chain is supported.

Do not run this migration chain against a database from an earlier revision,
and do not reset an existing database. Keep the matching earlier application
revision and a verified backup; moving older data requires a separately reviewed
migration plan. The new files neither adopt an existing database nor carry an
older upgrade path. If pointed at a previous installation, the first application
table CREATE collides with `users`; stop and restore the paired release rather
than dropping a table or marking migrations as applied.


The Portal frontend release includes one public **offline.html** snapshot.
Keep it at the same configured URL scope as **sw.js** (including a nonempty
Portal prefix). If the static snapshot changes, bump the offline cache version
in `web/public/sw.js` so previously installed workers replace the old page.
The worker caches only this asset; do not add signed-in HTML or API responses.
The inline recovery script is SHA-256-pinned by the worker, Nginx, Vite, and local
HTTP router. Update all four matching CSP hashes when the script changes; the
worker test verifies that the protected bytes and hashes stay in step.
