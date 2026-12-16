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

## Loopback-only password recovery QA mode

The isolated browser candidate adds `/{portal-prefix}/forgot-password` and `/{portal-prefix}/reset-password` plus two first-party JSON endpoints. These routes are absent by default. The runtime guard also checks the flag and environment, so a stale route cache cannot activate the preview in production. The portal sign-in displays a recovery link only when the current origin and feature configuration allow it. The existing PasswordBroker and credential guards remain in force. The endpoint accepts only addresses ending in `@example.test`, requires exact origin and Laravel's CSRF token, rejects active sessions, throttles by IP and normalized email, and disallows caching and referrers. The one-time link keeps its parameters in the fragment, which the React page removes after reading.

### Run on the active Mac

1. Use a disposable checkout and run `sh scripts/build-local.sh` from the repository root.
2. From `api/` use a fresh disposable SQLite file whose name ends with `.recovery-preview.sqlite`. The MySQL guard alternatively requires a disposable schema ending in `_recovery_preview` and transactional InnoDB tables. Set `APP_ENV=local`, `APP_DEBUG=false`, `ACCOUNT_PASSWORD_RECOVERY_ENABLED=true`, `ACCOUNT_PASSWORD_RECOVERY_DELIVERY=local_log`, `APP_URL=http://127.0.0.1:18991` and `SESSION_DRIVER=database`. Use an independent local app key and set the DB connection and database explicitly. Do not use the shared preview database or mount any real user data.
3. Run the standard `php artisan app:install` with only a fictional administrator at `admin@example.test`. From the repository root, bind the built app with `PORT=18991 sh scripts/serve-local.sh`; do not forward it or use a proxy. Visit `http://127.0.0.1:18991/login` in a guest Chrome profile and choose **Forgot password?** (prepend your configured prefix if using one).
4. In the same isolated checkout, open `api/storage/logs/recovery-preview-mail.log` privately to use the local link. The log uses file mode `0600` and is separate from the application log; no mail goes to SMTP or to any external provider. Do not print or paste the link/token into terminals, reports, screenshots, or chat. Do not capture the address bar on initial reset-page navigation.
5. Check that the browser removes the fragment, that reset completes, and that the new password can sign in while an independently started previous admin session no longer works. Remove the temporary database, mail log, browser test profile and loopback server after review. Preview must not run from an ordinary or shared checkout.

Automated feature coverage checks the preview HTML shell, actual guest JSON lifecycle with the framework CSRF cookie/header, private log mode, response protections, successful password write, and runtime gating when disabled or in production. The test removes its temporary database and mail log. Browser QA and production enablement are separate review gates. The loopback mode is not a production delivery channel.

The integrated local candidate was verified over live loopback HTTP with independent synthetic sessions: request accepted (202), reset completed (204) using the private log link, the old session was denied (401), and the new password could sign in. The Mac in-app browser also verified the localized request UI, generic response, and missing-link error. Successful token redemption in that browser was not performed. The separate browser-generated log contained only the synthetic test recipient and was verified mode 0600 without printing the link. Both previews and their disposable state were removed. Production routes and external email remain disabled.

### Native browser QA · 2026-12-15

The isolated candidate `43a1a06` passed the live Mac browser journey with fictional data: guest request and generic confirmation, opening the privately generated link, removal of the fragment from the browser URL, password reset success, normal sign-in with the new password, dashboard rendering, and sign-out. Earlier live HTTP checks separately verified that an existing authenticated session loses access after recovery. The actual browser run did not exercise a second signed-in profile.

The disposable loopback app, inbox viewer, SQLite database and private mail log were removed after review. No real mail was sent, no reset data was published, and this evidence does not authorize production enablement.

### Portal-prefix integration

The portal recovery pages and sign-in return link use the server-configured portal prefix. The private reset notification uses Laravel's named portal route and the fixed loopback application origin. API paths remain under `/api/v1/auth` and independent of the portal prefix. Recovery uses the shared new-password policy and bcrypt input constraints; it does not apply minimum-length checks when verifying existing credentials. The targeted feature lifecycle verifies a nondefault prefix and a stricter configured minimum, including successful reset after an ordinary rejected password choice. The earlier browser result predates this route integration.

## Explicit recovery configuration

Recovery settings are grouped under `auth.recovery` in `api/config/auth.php`. Existing environment variable names are unchanged. `ACCOUNT_PASSWORD_RECOVERY_ENABLED` defaults to false and `ACCOUNT_PASSWORD_RECOVERY_DELIVERY` defaults to `none`. Select exactly one delivery mode:

- `local_log`: synthetic `@example.test` recipients only, exact loopback origin and disposable database, in local/testing. The application does not call any network transport.
- `configured_mail`: requires an exact canonical HTTPS `APP_URL`, a DNS hostname (no path, query or fragment), `APP_DEBUG=false`, `SESSION_SECURE_COOKIE=true`, and an explicit trusted Laravel mailer name in `ACCOUNT_PASSWORD_RECOVERY_MAILER`. A configured SMTP, SES, Postmark, Mailgun or Resend transport may be selected; default, log, array, sendmail, fallback or round-robin transports cannot act as implicit delivery. Do not enable it until the environment owner has approved the specific transport and sender. Require HTTPS to be observed at the app via its existing trusted-proxy configuration; do not weaken origin checks to fix a deployment mismatch.

Configured recovery also requires a named asynchronous database queue connection (defaults to `database`; set `ACCOUNT_PASSWORD_RECOVERY_QUEUE_CONNECTION` to another reviewed database connection if needed). The synchronous, deferred, null and failover drivers do not qualify. Start and monitor a worker for the dedicated `password-recovery` queue before owner-approved enablement:

```sh
cd api
php artisan queue:work database --queue=password-recovery --tries=1 --timeout=30
```

Use the configured queue connection name in that command. The connection's retry-after must exceed 30 seconds. Keep the worker's configuration and encryption key consistent with the web process and restart it after deployment/config changes. Do not manually replay failed, stale invitations to reset credentials: the guest can start a fresh request.

Every syntactically valid configured-mode request queues the same Laravel-encrypted job before any account lookup. The job holds the encrypted recipient and a five-minute deadline; it does not contain a token or link. The worker drops expired jobs, rechecks the active configuration and account, and only then generates and sends the token. It makes one attempt; errors are reported without addresses or links. The HTTP response is generic even if enqueueing fails, so operator queue health monitoring is required. Preview log delivery stays synchronous because it has no network transport.

Changing the default app mailer does not affect recovery. A legacy global `mail.driver` override disables configured recovery because it would replace the selected named transport. Both modes require normal browser CSRF, original storage guards, and active administrator eligibility. The guest returns to normal sign-in after resetting and an enrolled TOTP factor is still required. Request responses are generic even when the account is ineligible or the transport fails; delivery failures log a fixed message without the account, link or token. No real mail or external delivery was sent during QA.

The current candidate also checks that password recovery leaves an already confirmed TOTP enrollment untouched. The focused Laravel lifecycle compares the encrypted authenticator secret, encrypted recovery-code set and confirmation timestamp, verifies that the replacement password starts the normal TOTP challenge rather than signing in immediately, then completes the native challenge with a fresh synthetic authenticator code. This is ordinary lifecycle coverage; it does not enable any recovery routes outside the opted-in loopback preview.

### Browser acceptance of explicit configuration · 2026-12-15

On live Mac Chrome, exact draft `f518ca6` used the nondefault `console` prefix. The fictional administrator requested the link and saw the generic demo confirmation. The private inbox opened `/console/reset-password`, the browser removed the fragment, and the app confirmed the password reset. The return action navigated to `/console/login`; signing in with the replacement password opened `/console/dashboard`, followed by sign-out. This visual smoke used a non-enrolled fictional administrator; preservation and enforcement of an existing authenticator are covered by the separate native Laravel lifecycle. The two loopback listeners and disposable database, mailbox, and preview files were removed. No external email was sent.

The subsequent compatibility draft on the always-on enrolled-TOTP baseline reran that native lifecycle with new TOTP enrollment disabled. A previously enrolled administrator still had to complete the authenticator challenge after resetting the password; account factors remained unchanged. This validates the separation between enrollment availability and verification of an existing factor.

### Portal client layout compatibility

After the React feature-folder refactor, recovery logic is under the authentication feature, with request adapters in `api/`, the screen in `pages/`, and shared form presentation in `components/`. The shared portal paths and existing invitation entry remain independent. Integration checks passed the full PHP and web suites, PHPStan, Pint, the generated API drift check, TypeScript and the production client build. Browser evidence above is still attributed to the earlier exact code; this layout-only integration did not repeat a live browser test.

### Final merged preview gate

The integrated default-off preview at `642af42` passed 167 PHP tests (2,004 assertions; one MySQL-only case skipped on SQLite), 163 web tests, TypeScript, ESLint, Pint, PHPStan and the production client build. Docker MySQL 8.4.13 passed 17 focused recovery tests (116 assertions). Its container and data were removed. Existing enrolled TOTP remains required after reset. The previous native-browser `/console` proof remains scoped to its tested fixture. This merge does not enable the feature or permit external email.

### Configured-delivery entry-point verification

A disposable synthetic HTTPS kernel test opened the prefixed portal sign-in, checked that recovery was advertised only at the canonical secure origin, requested a reset through the actual guest endpoint with its real secure cookie and XSRF header, verified both eligible and unknown requests enqueued encrypted copies of the same job without an inline email or token, captured exactly one message after running the queue through a named in-memory Laravel transport, redeemed the unprinted emailed link, and signed in with the replacement password. The same 202 response was returned for an unknown fixture address. HTTP, a wrong host, lack of secure cookies and unsafe/unconfigured mailer choices fail closed. This test sends no email externally. It is not a verification of an actual provider, TLS termination/trusted proxies, email deliverability or configured delivery in a live browser.
