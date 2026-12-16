# Admin authenticator enrollment and local sign-in (draft)

**Current state:** an opted-in local/testing manual-key setup and sign-in challenge for one synthetic admin. New enrollment is off by default. See deployment opt-in below. Signing in with an already confirmed factor requires TOTP independently of that setting. There is no factor replacement or passkey UI in this feature. Backup codes are a separate opt-in.

## Current account setup flow

1. Re-enter the current password. The API creates a session-bound, five-minute enrollment attempt and returns its setup key and attempt ID.
2. Pair the authenticator and verify one fresh six-digit code. Only this successful response exposes the eight pending backup codes; this step does not enable 2FA or change sessions.
3. Save the backup codes and explicitly activate the same attempt. Activation commits the factor and those exact codes, revokes other sessions and remembered sign-ins, and rotates the active browser session without signing it out. A canceled, replaced, unverified or expired attempt cannot activate.

Keep setup keys and codes out of persistent client state, logs, screenshots, and recordings. If the one-time verification response is lost, discard the setup and start again; there is no endpoint to re-read pending codes.


The initial unmounted proof added the nullable storage and model trait used by the pinned Laravel Fortify. That first version did not change any route, login response, session behavior, screen, QR delivery, email, or production setting. The automated test enables Fortify's confirmation option for one synthetic lifecycle in disposable SQLite.

The proof verifies encrypted storage for the secret and recovery codes, omission of all factor fields from model JSON, pending state before confirmation, confirmation by a real time-based test code, recovery-code rotation, and disablement. It does not verify a browser or the sign-in challenge. Standard sign-in, API contract, and the absence of inactive auth routes are covered by existing focused AuthTest; no authenticators or tokens are logged by the proof.

## Acceptance before exposing enrollment

- Use the existing first-party browser boundaries. Require an active admin and a recently re-confirmed password for factor management, a confirmed authenticator before treating a pending enrollment as active, and a time limit on abandoned setup. Keep credentials out of persisted browser state, telemetry, logs, exports, and screenshots. Use a local setup presentation and no-store responses.
- Verify that a pending factor cannot be used for a login challenge, that confirmed factors gate protected session creation, and that challenge state expires, remains bound to the same browser, and is cleared on completion or failure. Define the documented session revocation policy for disablement, replacement, and recovery before activation.
- Define single-use semantics for recovery codes and confirm consistency under concurrent requests using the supported transactional store. Code disclosure, rotation, and redemption are separate operations. Verify unavailable dependencies produce safe states and that no real email is sent.
- Test EN/ID desktop and mobile enrollment, keyboard interactions, cancellation, legitimate sign-in, code rotation and disablement in a disposable browser and database. Verify rollback and data retention rules explicitly; removing the migration columns removes enrollment records.
- Keep passkeys separate: WebAuthn requires a verified origin/RP ID and device/browser checks. Neither passkeys nor password reset are enabled or implied by this proof.

Verified on Mac: 10 focused SQLite tests, 277 assertions; Pint passed for changed PHP files. MySQL, browser, routes and production activation were not exercised.

Follow-up MySQL verification: the same 10 focused tests (277 assertions) passed on a disposable Docker MySQL 8.4.13/InnoDB instance. The test container was removed. The browser challenge and activation gates above are still open.

### Native sign-in challenge proof

The initial feature test registered the native Fortify challenge controller inside the test application only. The existing password-login route, encrypted cookies, CSRF header, database-backed sessions, and enabled-admin session endpoint are used by separate, same-origin HTTP kernel requests. Password acceptance reports only that a second factor is needed; the session endpoint remains unauthenticated until a fresh authenticator code is accepted. Fortify then rotates the session, and the synthetic admin can read their session and sign out. A deterministic authenticator clock uses separate time steps for enrollment and login without replacing Fortify's verifier or clearing its cache. No credentials are emitted by the test.

This is server-side proof, not a shipped endpoint, frontend flow, or browser verification. To mount the challenge, first define and review bounded pending state and enabled-admin revalidation at completion, TOTP-only input policy, handling of existing auth/session safeguards, and the recovery-code policy above. Treat all unresolved checks as rollout gates; the real app still ships with Fortify two-factor disabled.

Focused SQLite QA: 11 tests, 301 assertions (enrollment, native challenge and existing AuthTest); Pint passed.

The isolated Fortify HTTP-kernel challenge at `8849619` also passed on Docker MySQL 8.4.13: 11 tests, 301 assertions, including the native verifier and session rotation. That version registered its challenge route only inside the test. The disposable container was removed; no route, flag, or browser enrollment has been enabled in the application.

### Opt-in local sign-in preview

The draft adds a React authenticator prompt and first-party challenge on `/api/v1/auth/two-factor-challenge`. The route is mounted only when `AUTH_LOCAL_TOTP=true` and Laravel is in `local` or `testing`; it is absent by default and in a production boot even if the flag is set. Use a disposable local database, a synthetic admin with an already confirmed fixture, database-backed sessions, and a lock-capable cache. Keep the app bound to loopback and do not ship local caches. This flag enables sign-in only, not enrollment, QR links, recovery-code login, or passkeys. Do not copy a fixture secret, authenticator code, or QR into terminal output, logs, telemetry or screenshots.

After the password is accepted for an enrolled admin, Fortify returns `two_factor: true` without granting an authenticated session. The draft renews the pending session ID, caps the challenge window at three minutes, and attaches a keyed fingerprint of the user's password/factor state to the server-side pending session. Submission requires the current first-party browser session and CSRF token. The completion request accepts a six-digit string, rechecks current enablement/admin authorization and enrollment, then delegates authenticator verification and authenticated session establishment to native Fortify. The login and challenge routes use session locking in the local pilot; the challenge is also rate limited. After successful verification, pending state is cleared, and React reads the authenticated identity from the server. The form does not store codes outside transient memory, and clears the input on submission. A rejected code can be retried until the time window or request limit runs out. Back returns to the sign-in form; pending server state expires automatically or is superseded by the next password attempt. Returning to a fresh session requires entering the password again.

Keep the flag off outside disposable local environments. Still required before any production design: full browser parity/keyboard/mobile QA, MySQL verification for the new mounted route, concurrency and account-state transitions with the deployment's lock-capable session/cache configuration, cleanup and rollback rehearsal, and the enrollment/disable/recovery policies listed above. No production acceptance or enrollment UI is implied.

The integrated opt-in local candidate at `be68250` passed 129 PHP tests (1,598 assertions), 129 web tests, TypeScript and OpenAPI drift. Docker MySQL 8.4.13 passed 11 focused tests (301 assertions). On Mac the signed-out synthetic 390 px browser reached the Indonesian authenticator prompt after a correct password and returned to sign-in via Back. Successful code entry was verified by native HTTP tests, not by this browser review. The temporary browser preview and Docker database were removed. Production stays off.

### Consolidated routes and current verification

The follow-up rebases the local pilot on main's consolidated `routes/api.php`, using `ApplySessionApiPolicy`, `PrepareLoginRequest` and `RequireXsrfToken`. The focused test now boots with the local opt-in and exercises the actual app routes rather than registering a substitute. PHP 8.4.28 / SQLite passed 18 tests (374 assertions) across enrollment, native TOTP login, existing auth and baseline. The route was absent in default local and both production boots (including with the flag explicitly set) and present in opted-in local. Web auth passed 23 tests, TypeScript, OpenAPI drift and build; focused PHPStan and Pint passed.

Prior MySQL and 390 px prompt evidence applies to the previous draft, not a new browser run after consolidating the routes. The remaining live check is to enter a valid synthetic code in Chrome and verify the protected workspace is reached using the resulting session; keyboard/mobile and failure guidance also still need live review. At that checkpoint, there was no user-facing enrollment, factor replacement/disable flow, or recovery-code redemption. Finish policy and lifecycle QA before providing such controls or discussing release.

### Historical local manual-key enrollment

In the original opt-in loopback pilot (superseded by the current flow above), the instructions were to sign in as a fictional admin and look for **Authenticator app** on the dashboard. Enter the current password. The server shows a manual setup key in a private, no-store response and binds a five-minute setup window to this browser session and the account's current credentials. The key is generated by Fortify's provider and held encrypted in server-side session data until confirmation; it does not change the user row before a valid code. Cancel discards pending setup. Do not capture the key or verification codes in recordings, logs, or screenshots. Use a disposable authenticator profile and do not connect personal credentials.

Enter a six-digit code. Fortify validates it before persisting the confirmed authenticator. The protected account routes require an enabled admin, explicit CSRF token and rate limiting. Confirmation rechecks the account under a database row lock, deletes saved sessions and rotates the verified initiating browser session and CSRF token. The pilot requires database sessions using the user database so these database writes can be transactional. At sign-in, use the next fresh code from the authenticator, not the code just used to confirm. This historical local-pilot walkthrough does not cover QR, replacement, disablement, recovery-code login, or non-local enablement. Keep pilot data out of non-local environments.

Verification from consolidated main `33c6429`: PHP 8.4.28 / SQLite 18 tests, 417 assertions, including current-password setup, cancellation and restart without a saved factor, native confirmation, saved session revocation (including a second signed-in session), and native TOTP login afterward. Route inventory: all four routes absent in default local and in production even with the flag set, present with local opt-in. Frontend: 33 focused tests, TypeScript, OpenAPI drift, build; focused PHPStan and Pint passed.

Still required: keyboard, mobile and cancellation review in a browser, and a disposable MySQL proof of this enrollment increment. Before any real deployment, explicitly decide how to handle other requests in flight during session revocation, storage/rollbacks, and getting help with a lost, replaced or disabled factor. Earlier MySQL/Chrome evidence concerns sign-in only, not this enrollment.

### Live synthetic enrollment evidence

On the Mac, the local in-app browser completed the ordinary enrollment flow against the built application in `bfd0e3d`: a synthetic admin signed in with a password, re-confirmed the current password, entered manual setup, submitted a valid authenticator code, and was signed out. The next password sign-in displayed the TOTP challenge. A fresh code opened the authenticated dashboard, and the final sign-out succeeded. This confirms the actual client-to-server handoff as well as native verification in the isolated SQLite preview.

No setup key, authenticator code, or account credential is included in this evidence. The owned preview listener was stopped and its temporary database, session/cache state, helper, configuration and bundled files were removed. No production enablement, MySQL enrollment verification, or replacement/disable/recovery behavior was exercised.

### Portal integration candidate

Integrated on portal base `1037ae1`: enrollment and challenge use shared `portal-*` styles, the configured portal login path, the existing session API policy and the shared current-password validation rule. Global new-password validation and the portal API/route names are unchanged. PHP 8.4.28 / SQLite: 135 tests, 1,702 assertions. Web: 133 tests, TypeScript, OpenAPI drift and build. Route inventory remained 0 with local off, 4 with local on, and 0 with production on or off. Focused static analysis and formatting passed. The full live synthetic enrollment evidence above predates this portal integration; no new live browser or MySQL run on the integrated candidate is claimed.

Docker MySQL 8.4.13 on the exact integrated code (`433535a`): 11 focused auth and enrollment tests, 347 assertions. The disposable database used loopback only and its container and volumes were removed. No production activation.


### Enrollment and existing-factor enforcement

The local enrollment flag controls only new enrollment. Fortify's confirmed-factor challenge runs at sign-in even when enrollment is disabled. The challenge route stays registered regardless of flags or route cache; it requires a live pending browser challenge created after password verification, CSRF, a rate limit, and an enabled administrator with the same enrolled factor. Accounts without a confirmed factor retain ordinary password sign-in.

Rebuild the configuration and route caches and restart all application workers as part of changing enrollment settings. Use a stable application key, a shared lock-capable cache, and supported server-side session storage. Do not roll back to code that ties factor enforcement to the enrollment toggle if any confirmed factors exist. Before real enrollment, approve and verify an audited lost-factor procedure. Turning off enrollment or resetting the user's password must not be used to suppress the factor.


### Deployment opt-in

Both switches default to false and are evaluated independently from enforcement for enrolled accounts:

| Setting | Purpose |
| --- | --- |
| `AUTH_TOTP_BACKUP_CODES=true` | Allows enrolled admins to generate and redeem backup codes in staging/production. Does not create or remove an authenticator. |
| `AUTH_TOTP_ENROLLMENT=true` | Allows new authenticator enrollments in staging/production, only while the backup-code switch is also enabled. |

A deployed request must use the exact canonical HTTPS `APP_URL` (scheme and host only), `APP_DEBUG=false`, `SESSION_DRIVER=database`, `SESSION_SECURE_COOKIE=true`, and the same database connection as users. Use a shared database or Redis cache for session locks and rate limits, and a stable application key across workers. Provision the database/session/cache tables and enable HTTPS before toggling either setting. Configure the trusted HTTPS proxy correctly if one terminates TLS. Rebuild config and route caches in the target environment, then restart all app workers. Do not copy local caches into a release. Confirm that the first enrolled admins create and securely save backup codes before relying on the feature. Establish a verified, audited operational recovery procedure if both factors are lost; there is no operator bypass here.

The previous `AUTH_LOCAL_TOTP` and `AUTH_LOCAL_TOTP_RECOVERY_CODES` flags still only act in the isolated preview modes. Disabling either deployment switch does not disable confirmed factors. Do not disable backup redemption as a normal rollout rollback after users have enrolled; leaving it enabled allows existing backup codes to remain usable while enrollment is paused.

The authenticated session response advertises these capabilities as `totp_enrollment` and `totp_backup_codes`. The sign-in challenge separately advertises `recovery_code_available` after password verification. Do not infer capabilities from client settings or environment labels.

### Self-service disable

With authenticator management enabled, an enrolled account can disable 2FA from an authenticated session by confirming its current password. No second code prompt is necessary. Successful disable clears the factor and its backup codes, revokes other sessions and remembered sign-ins, rotates the current session and CSRF token without signing it out, and records an audit event without credentials. Subsequent sign-ins no longer require the disabled factor.
