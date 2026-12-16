# Admin account recovery

An internal action proves issuance and redemption with synthetic accounts in `local` and `testing` on a single SQLite connection. The HTTP recovery design below remains inactive. See [Laravel password reset documentation](https://laravel.com/php/docs/13.x/passwords) for the native broker contract.

The proof trims and lowercases the supplied account email, checks administrator eligibility, and issues a token directly through Laravel 13.46.0's broker. No mail, queue, or reset event is involved. Redemption wraps the password write, remember token clearing, deletion of that account's persisted session rows, and broker token consumption in one transaction. Test coverage includes ordinary retry after consumption and rollback when token deletion fails. Issuance throttling and validation of a user-facing password submission belong to the future entry point.

From `api/`, run `vendor/bin/phpunit tests/Feature/Security/RecoverAdminCredentialsTest.php` and `vendor/bin/pint --test app/Actions/Account/RecoverAdminCredentials.php tests/Feature/Security/RecoverAdminCredentialsTest.php`. PHPUnit uses disposable in-memory SQLite. MySQL lock ordering, late session saves, missing password fingerprints, and automatic password rehash concurrency remain unverified.

Keep recovery off by default. When approved and enabled, register only the recovery endpoints in `api/routes/api/v1/auth.php`, keeping Fortify’s automatic routes suppressed. Use Fortify’s reset feature and Laravel’s existing database password broker, `User` model, and enabled-users provider. Apply the existing `access-admin` eligibility rule at issuance and redemption. Email identifies the existing account and supplies the destination already on file. Recovery never changes email, verifies it, or registers an account.

## Guest JSON contract

Both POSTs use the existing same-origin browser API, CSRF cookie bootstrap and token header, JSON responses, and `Cache-Control: private, no-store`. Reject active sessions with JSON `409`. With recovery off, both routes return the ordinary JSON `404`.

| Endpoint | JSON body | Result |
| --- | --- | --- |
| `POST /api/v1/auth/forgot-password` | `email` | `202` with the same generic message for eligible, unknown, disabled, ineligible, and broker-throttled accounts. |
| `POST /api/v1/auth/reset-password` | `email`, `token`, `password`, `password_confirmation` | `204` on success, then sign in normally. One generic `422` for unknown, disabled, ineligible, expired, invalid, or used links. |

Use the signed-in password rules and localized EN/ID validation. Rate-limit both endpoints by IP and normalized email independently of account existence. Use the configured canonical application origin for a stable portal-prefixed reset link, with email and token in the fragment to keep them out of HTTP URLs. Strip the fragment after reading it, use a no-store page with no referrer, and exclude recovery payloads and links from logs, traces, and analytics.

## Revocation and races

Signed-in password change locks the user, clears the remember token, and invalidates the current session. The existing session authentication middleware rejects other sessions with an old password fingerprint. Reset must revoke **every** prior session and remain a guest.

The broker checks the token before invoking its callback and deletes it afterward. Wrap the entire broker reset in a transaction on the shared user, token, and session database. Lock the user row before broker validation and recheck eligibility under that lock. Save a freshly hashed password, clear the remember token, delete all user session rows, and commit token consumption together. Serialize issuance, signed-in password change, and account status changes on the same user lock. Invalidate outstanding reset tokens on password and status changes, and dispatch notifications and reset events only after commit.

Require protected requests to match a password fingerprint bound to the credential verified at sign-in. The pinned Laravel guard already stores a password-derived fingerprint on normal login, so start there rather than duplicating authentication. Its generic session middleware can initialize a missing fingerprint later; it does not by itself provide the draft's fail-closed guarantee. Review legacy or remembered session handling and the automatic password-rehash path before enabling recovery. Verify that missing or stale fingerprints cannot authorize later requests, even if a late session save survives row deletion. Requests already authorized before reset may finish.

## Verification and rollout

Use only fake notifications and disposable reserved-domain fixtures locally. Future tests should prove response equivalence, CSRF, expiry, replay, rollback, and MySQL races between issuance, reset, login, password change, and deactivation. Run future same-origin browser tests from the fake link through reset and sign-in, including a second signed-in browser that loses access. Decide the mail sender, provider, and enabled environments before rollout. Real delivery requires explicit approval.

## Isolated action proof (draft; not for merge)

The lifecycle test signs in a fictional admin and confirms their identity through `GET /api/v1/auth/session`. After the internal recovery action runs in-process, the same client's next session read returns HTTP 401. A clean client bootstraps its own cookies, signs in with the recovered password, and reads the same identity.

Both login POSTs present the session cookie and the `X-XSRF-TOKEN` header obtained through the existing `GET /api/v1/auth/csrf` flow. The test binds the application environment to `local` in-process so Laravel validates the login tokens instead of using its unit-test bypass. The login requests omit origin metadata, so the origin shortcut cannot satisfy the check. The GET requests do not require token validation. Direct recovery has no HTTP CSRF check. This run covers valid login tokens only.

The focused draft suite passed on disposable in-memory SQLite (13 tests, 59 assertions); Pint passed for the changed test. The internal action still uses the pinned native broker on one checked SQLite connection in local/testing. Recovery remains unmounted, with no notification or mail delivery.

This is not a MySQL, browser, or shared-session concurrency proof. Missing and stale credential markers, password rehashing, MySQL lock order, safe issuance throttling, the public error envelope, and session checks with the actual recovery entry remain approval gates. Retain the access boundary and do not wire the form until those gates are resolved.

### MySQL eligibility review at `0df1e36`

Laravel 13.46.0's database broker resolves its token repository through the database manager. Reset reads the user through the configured provider and checks the token with an ordinary read, then runs the callback and deletes the token. The action checks the repository's connection object against the user connection and deletes session rows through that same object. Laravel's database session driver resolves its configured connection through the database manager, which caches connections by name. The action rejects different connection names and split read/write configuration. Laravel uses the write PDO for reads inside a transaction and emits `FOR UPDATE` for MySQL's `lockForUpdate()`. Sharing the PDO still leaves MySQL's transaction snapshot relevant to ordinary reads, particularly if a caller already opened a transaction and established a snapshot before recovery acquires the user lock.

Keep MySQL eligibility closed. The shared sign-in flow validates credentials and can then save a rehash through the inherited Eloquent provider. That save neither takes the recovery lock before verification nor checks that the verified hash still matches the persisted hash. The next decision requires identity-owner review of how sign-in can bind rehashing and session issuance to the credential version it verified, including how protected requests handle late session writes and missing fingerprints. For MySQL eligibility, also decide whether recovery must own the outermost transaction so broker reads start after the user lock. Require the same connection instance and transactional InnoDB tables for users, tokens, and sessions. Verify those assumptions on the disposable schema before allowing the driver.

The existing `scripts/check-mysql-local.sh` harness starts a fresh MySQL 8.4 data directory and uses a private Unix socket with networking disabled. The task owner can run the baseline serially as an unprivileged user from an env-file-free disposable worktree with `sh scripts/check-mysql-local.sh`. The baseline does not exercise recovery. Once MySQL eligibility is approved, also run `sh scripts/check-mysql-local.sh 'RecoverAdminCredentialsTest::test_issued_token_resets_only_the_named_admin_and_is_consumed'` for the ordinary functional path. The whole recovery class currently includes a SQLite-specific rollback trigger. The existing test class uses `RefreshDatabase`, which opens a test transaction. That functional path alone cannot verify outermost transaction ownership or lock ordering across connections.

### Local mail-log acceptance check

The SQLite recovery test uses Laravel's real reset notification and log mail transport, not SMTP or a mail fake. It writes one synthetic account's message to a private temporary log, reads the localhost link, and passes the parameters from the link to the internal recovery action. It checks one-time use, revocation of the old signed-in session, and sign-in with the new password. The temporary log is deleted in a finally block. The localhost link is a test input, not an enabled HTTP route. Never log live recovery links or tokens.

Verified on macOS: 13 focused SQLite tests, 63 assertions; Pint passed. This does not verify the browser reset form, concurrent MySQL requests, or release readiness.

### Docker MySQL functional check

A disposable Docker MySQL 8.4.13 instance with a synthetic database and a loopback-only application connection passed 31 existing auth, password, and session tests (796 assertions). A scratch copy then allowed MySQL in the driver guard solely for three sequential recovery tests (39 assertions): read the local mail-log link and reset, refuse token reuse, end the old session, sign in with the new password, preserve other sessions, and deny ineligible accounts. The scratch guard change was discarded. The scratch copy, test logs, container, and anonymous volumes were removed; neither main nor the recovery draft enables MySQL recovery.

These tests are functional checks, not evidence about simultaneous requests or the browser reset page. MySQL recovery remains closed.

### Credential write serialization candidate

The local/testing draft permits MySQL when recovery owns the outer transaction. It locks the account before broker reads and writes. The enabled user provider keeps the framework's normal rehash behavior but locks the same account and only rewrites the password if the persisted hash still equals the one verified at login. Sessions retain the hash from their own authenticated user instance; the provider does not replace it with a hash it did not verify. No reset routes or notification delivery were enabled.

On macOS, the exact candidate at `4110ca1` passed 45 focused tests on SQLite (875 assertions; MySQL transaction check skipped) and on Docker MySQL 8.4.13/InnoDB (871 assertions; SQLite-only rollback trigger skipped). This includes ordinary rehash/login, post-reset session revocation, one-use mail-log recovery, and MySQL rejection of nested transactions without a scratch guard override. The temporary Docker instance and test data were removed.

This is not a live browser or overlapping-request verification. Production/default-off rollout, non-InnoDB configuration policy, MySQL rollback parity, and browser acceptance remain open.

### Review follow-up: pending tokens on password change

Signed-in password change now removes that account's pending recovery record in the same transaction that updates the credential. The focused SQLite suite confirmed cleanup, unchanged unrelated records, and the updated credential (30 passed, 241 assertions; one MySQL-only check skipped). The reset endpoint remains unmounted. Review still requires verified transactional storage for a deployment and browser-level reset acceptance.

The updated candidate at `d04a30e` also passed 46 focused tests and 876 assertions on a fresh Docker MySQL 8.4.13/InnoDB instance (one SQLite-only rollback test skipped). The temporary database and container were removed.

The recovery draft now also checks that the three required MySQL tables use InnoDB before performing a credential operation. Commit `e7e3138` passed 14 focused tests on SQLite (68 assertions; one MySQL-only check skipped) and Docker MySQL 8.4.13 (64 assertions; one SQLite-only check skipped). The MySQL tests used the real engine prerequisite without an override. No reset routes or mail delivery were enabled.

Rollback and retry now use one portable, benign interruption after token deletion in the disposable test harness instead of the SQLite trigger. The interrupted transaction preserves the account credential, remember state, session and token. Retrying successfully updates the credential and consumes the token. The focused proof at `678f636` passed in SQLite (14 passed, 71 assertions, one MySQL-only check skipped) and Docker MySQL 8.4.13 (15 passed, 73 assertions). No browser reset routes were added.

## Recovery configuration

Enable password recovery with `ACCOUNT_PASSWORD_RECOVERY_ENABLED=true` (default: false). It uses the same Laravel default mailer as email verification and team invitations, selected by `MAIL_MAILER`. Supported transports are SMTP, SES, Postmark, Mailgun and Resend; log, array, sendmail, failover and round-robin transports don't qualify. There is no separate delivery switch.

Use an exact canonical HTTPS `APP_URL` with a DNS hostname and no path, query or fragment. The application must observe the request as HTTPS through its trusted-proxy configuration, with `APP_DEBUG=false` and `SESSION_SECURE_COOKIE=true`. Approve the transport and sender before enabling recovery outside development. For development, test with an isolated database, synthetic accounts, and Mailpit configured as the default SMTP mailer. Never send synthetic recovery requests to a real provider or include reset links or tokens in logs, screenshots, or reports.

Configured recovery also requires a named asynchronous database queue connection (defaults to `database`; set `ACCOUNT_PASSWORD_RECOVERY_QUEUE_CONNECTION` to another reviewed database connection if needed). The synchronous, deferred, null and failover drivers do not qualify. Start and monitor a worker for the dedicated `password-recovery` queue before owner-approved enablement:

```sh
cd api
php artisan queue:work database --queue=password-recovery --tries=1 --timeout=30
```

Use the configured queue connection name in that command. The connection's retry-after must exceed 30 seconds. Keep the worker's configuration and encryption key consistent with the web process and restart it after deployment/config changes. Do not manually replay failed, stale invitations to reset credentials: the guest can start a fresh request.

Every syntactically valid recovery request queues the same Laravel-encrypted job before any account lookup. The job holds the encrypted recipient and a five-minute deadline; it does not contain a token or link. The worker drops expired jobs, rechecks the active configuration and account, and only then generates and sends the token. It makes one attempt; errors are reported without addresses or links. The HTTP response is generic even if enqueueing fails, so operator queue health monitoring is required.

Switching to an unsupported mailer disables recovery. Both endpoints still require normal browser CSRF and administrator eligibility. After reset, users return to normal sign-in and an already enrolled authenticator is still required. The reset link uses the configured portal prefix, but the API remains under `/api/v1/auth`. The token stays in the URL fragment, which the client removes after reading.

### Verification

Synthetic HTTPS integration tests exercise the real guest endpoint and secure cookies, encrypted queue job, mail capture, password reset, and new sign-in. They verify identical responses for known and unknown addresses, fail-closed behavior for HTTP and unavailable mail or queue, and that an already enrolled authenticator remains required after reset. No external mail is sent.
