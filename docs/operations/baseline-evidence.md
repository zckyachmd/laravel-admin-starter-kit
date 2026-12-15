# Baseline evidence · 2026-12-14

Mac local PHP 8.6.0, Composer 2.11.3, Node 26.13.1/npm 11.20.0. Composer resolves against PHP 8.4 for compatibility; an actual PHP 8.4 runtime still needs CI evidence.

- Laravel 13.46.0, Fortify 1.45.0, Spatie Permission 8.6.1, Larastan 3.16.0 in the Composer lock.
- React 19.3.1, React Router 8.5.4, Vite 8.4.3, Tailwind 4.3.5, Vitest 5.1.2 and TypeScript 5.9.3 in the npm lock. TypeScript 7.0.2 was refused because OpenAPI TypeScript 7.13.0 declares TypeScript 5.x support. No forced dependencies or prereleases.
- Pass: new SQLite file migrations, Composer strict validation and platform requirements, PHPUnit 5 tests / 18 assertions, Pint and Larastan. npm OpenAPI drift check, typecheck, two Vitest tests, production build.
- Pass: loopback HTTP /, /up, hashed JS and /api/v1/health; an unknown API path returned 404. Inspection verified default seeding creates no accounts and auth mutation routes are not exposed.
- Composer audit: no advisories reported. npm audit: no vulnerabilities reported. This is scoped to resolved locks, not an application security assessment.
- Bundle probe: initial JS about 102.06 kB gzip with React Router included, CSS 1.98 kB gzip. The previous project's 50 kB JS goal is not met by this baseline; determine the new project release budget with measurements and owner review rather than quietly raising a target.
- Not run: actual PHP 8.4, MySQL 8.4 concurrency, production deployment, SSR, end-to-end auth, UI accessibility matrix. No background preview service is kept running.

## Node security patch · 2026-12-14

The initial run above used Node 26.13.1. The project now pins 26.15.0, which includes the December Node.js security fixes. Contract check, typecheck, web tests and build passed on the updated Mac runtime. See https://nodejs.org/en/blog/vulnerability/december-2026-security-releases.

## Admin profile integration · 2026-12-14

- Runtime: PHP 8.4.28, Node 26.15.0 and disposable SQLite on Mac. The profile contract is pinned in OpenAPI and matches generated TypeScript.
- The same-origin profile smoke verifies sign-in, CSRF-protected update, a separate session read confirming the new name and unchanged email, then logout and guest denial. The test account and database are disposable.
- Browser check in Indonesian: sign in, save the display name, reload the dashboard, confirm the saved name and unchanged read-only email, and sign out to the login URL without losing the locale. No real user data was used.
- 26 PHP tests and 29 web tests passed. Build and typecheck passed. MySQL 8.4 and production deployment were not tested in this checkpoint.

## Password rotation integration · 2026-12-14

- Tested on the Mac with PHP 8.4.28, Node 26.15.0 and disposable SQLite. 43 PHP tests (490 assertions) and 46 web tests passed, along with contract drift check, build, typecheck, Pint and Larastan.
- Loopback smoke verified two signed-in sessions before the change. Both old sessions were denied afterward, the old password was rejected, and the replacement password signed in.
- Browser verification in Indonesian: sign in as a fictional admin, change the password, see the distinct success notice on the sign-in URL, then sign in with the new password. The demo server and its temporary database were removed.
- MySQL row-lock behavior under concurrent production traffic, device/session management UI, password recovery and higher authentication factors were not verified in this slice.

## Laravel conventions and installer · 2026-12-14

- Laravel registers `api/routes/api.php` with the `/api` prefix; the browser authentication group is `/api/v1/auth`. Route cache and route listing succeeded. The health route does not set a session cookie.
- `app:install` was tested with an empty SQLite database, with a resumed setup, and with opt-in local sample data. Production-mode tests denied demo setup before writes. No real installation or deployment was changed.
- 50 PHP tests (572 assertions), 47 web tests, OpenAPI drift check, typecheck, build, Pint and PHPStan passed. The HTTP suite verified login, cookie/CSRF flow, profile update, password rotation, denial of old sessions and successful replacement sign-in.
- QA used disposable SQLite on the Mac; no MySQL or production release was attempted.

## Recent browser sessions · 2026-12-14

- SQLite: 57 PHP tests, 64 web tests, Pint, typecheck, generated types and browser asset build passed. The HTTP smoke validated private response shape, selective revocation with CSRF and continued access from the initiating session. Larastan passed.
- MySQL 8.4.13: 44 focused authentication/profile/password/session tests passed (841 assertions) in a fresh temporary socket-only database. No shared database, MySQL service, or production system was touched.
- In-app browser on Mac, Indonesian locale and fictional data: opened two independent loopback sessions, cancelled the first attempt, then revoked the second session. The first stayed on the dashboard; the second returned to sign-in when reloaded.
- The list reflects recent database session records, not online presence. Session metadata is deliberately coarse; raw session identifiers, IP addresses and payloads are not rendered. No deploy was performed.

## Fresh installer on MySQL 8.4 · 2026-12-14

Two focused installer checks (26 assertions) passed on separate fresh MySQL 8.4.13 databases with networking disabled: normal install and rerun remained at one administrator with no demo data; explicit local demo produced a disabled non-admin and did not overwrite it on rerun. This did not test two concurrent installs.

## Read-only user directory · 2026-12-14

- SQLite: 70 PHP tests (1,018 assertions) and 76 web tests passed, plus OpenAPI drift, typecheck, build, Pint, Larastan, and the full ephemeral HTTP smoke.
- MySQL 8.4.13: 12 directory tests (63 assertions) passed on a temporary socket-only instance.
- Mac browser check with fictional data: direct access after login, search for one user, reload the bookmarked filter URL, and inspect a 390 px viewport. At this checkpoint the directory cannot create, change, disable, or export accounts.

## Non-admin account status and installation isolation · 2026-12-14

- 90 PHP tests and 88 web tests passed on SQLite; 75 focused tests (1,033 assertions) passed on MySQL 8.4.13 via the new socket-only fixture runner. Tests include transactional audit rollback, non-admin-only changes, and prior-session denial after reactivation.
- The HTTP smoke confirmed admin protection, target session revocation, denial of a new disabled-account sign-in, and continued access for the acting admin. Browser verification checked cancel, confirm, reload, and persisted status using fictional accounts.
- Before isolation, two simultaneous first installs on a fresh MySQL database produced one migration collision. With Laravel's local file command mutex the second process stopped at the explicit busy guard before migrations; the winner installed one admin and one claim. This is a same-installation-host check, not a distributed lock.

## Account language and theme · 2026-12-14

- Full localhost check passed: 96 PHP tests (1,223 assertions), 103 web tests, OpenAPI drift and TypeScript, production build, and disposable HTTP smoke. Pint and Larastan passed separately.
- MySQL 8.4.13 socket-only verification passed 81 tests (1,097 assertions).
- Mac browser fixture verified language changes clear a valid temporary URL override and dark stays active on navigation and return after sign-out. Light, Dark and System use the expected document colors; signing out clears the private theme override. The older app only served as visual reference; no full shadcn/UI conversion is included in this checkpoint.

## Per-user status history · 2026-12-14

- Full local check: 101 PHP tests (1,307 assertions), 111 web tests, typecheck, OpenAPI generation check, build, and HTTP smoke. Pint and Larastan passed; MySQL 8.4.13: 86 tests (1,181 assertions).
- Mac browser fixture verified the empty state, new audit entry after a real status change, focus restoration after closing, and separation when switching to another user. The history is read-only and administrator-only; it does not expose actor email, session details, or another user's events.

## Disposable MySQL backup/restore · 2026-12-14

- MySQL 8.4.13 local rehearsal passed in about 18 seconds for the small synthetic fixture. It restored migrations, account status, preferences and status-audit rows into a fresh schema and authenticated the recovered administrator through Laravel's guard. Source schema and data remained unchanged. Temporary server and dump were removed.
- Shell syntax passed; an isolated fixture with an `api/.env` file was rejected before accessing MySQL. The comparison preserves data byte-for-byte and normalizes only the redundant explicit charset spelling on matching MySQL column declarations.
- This is not a production RTO/RPO measurement, deployment, media recovery test, or app-artifact rollback verification. See [the restore runbook](restore.md).

## Lockfile advisory recheck · 2026-12-14

On the locks at checkpoint `4168b29`, `composer audit --locked` reported zero known advisories or abandoned packages, and `npm audit --package-lock-only` reported zero advisories across all severities. No packages were installed or changed. This records the registries' current results for these specific locks, not a general security assurance.

The follow-up restore drill cleared synthetic archived sessions, remember tokens, and password-reset token records in the restored schema only, then verified fresh admin authentication and an unchanged source dump. This verified the fixture records and cleanup, not real token replay or a production session provider.

## Session issuance and artifact rollback · 2026-12-14

- The native Fortify password-change regression now checks fingerprint storage before the second login's first protected request. Both that session and a third, already-established session are rejected after ordinary password rotation, and a fresh sign-in works. The focused auth suite passed on SQLite and disposable MySQL 8.4.13 (8 tests, 247 assertions each). This is evidence for ordinary password rotation, not the unimplemented recovery flow, concurrent credentials, or missing-marker handling.
- Local artifact switch passed from `8addf7c` to `1755b9a` and back to the exact original artifact on one loopback origin. Built both commits separately from matching locks and verified each private HTML entry, both emitted assets, liveness, and three expected 404s (unknown API, absent asset, direct private entry). A Laravel read verified a synthetic SQLite sentinel and the database hash stayed constant throughout. This did not test worker restart, production caches, or database rollback across incompatible schemas.

## Sign-in after a bcrypt policy change · 2026-12-14

- The focused browser-auth suite passed on SQLite and temporary socket-only MySQL 8.4.13 (9 tests, 263 assertions on each). Pint passed for the changed test. Normal sign-in with the synthetic administrator's older bcrypt hash saves the new cost, binds the database session to the updated hash before the first protected request, and accepts a fresh session-status request.
- This proves the ordinary sequential path only. There is no password-reset endpoint, and this does not establish the behavior of concurrent rehash, recovery, or late session writes.

### Filtered user directory export

On macOS, the integrated CSV implementation passed the full SQLite PHP suite (106 tests, 1,380 assertions), the full web suite (114 tests), TypeScript and OpenAPI drift checks. Focused directory/export/status checks passed in disposable Docker MySQL 8.4.13 (40 tests, 318 assertions). In the live in-app browser, a synthetic administrator applied a name filter then selected Export CSV. The saved file contained exactly the three documented columns and one matching synthetic row, with no email or ID. The test file and disposable MySQL container/volumes were removed.

### Admin access catalog and operator diagnostics

The combined increment passed 118 PHP tests (1,448 assertions) and 122 web tests, plus the build, TypeScript, and OpenAPI verification. Five focused tests passed on disposable MySQL 8.4.13 (33 assertions). In the Mac live browser a synthetic admin navigated to Diagnostics, explicitly ran the check, and saw the application respond with database health marked not checked. In User Directory, the read-only access catalog correctly showed Admin can use the portal and Member cannot. No role changes, extra database probe, external call, or production diagnostic data were added. Preview and test resources were removed.

### Create-only user import

The integrated app passed 127 PHP tests (1,560 assertions), 123 web tests, TypeScript and OpenAPI drift checks. The 13 focused import/parser tests also passed in disposable Docker MySQL 8.4.13 (126 assertions). In the Mac live browser, an administrator validated a synthetic CSV, confirmed the create-only operation, and saw one inactive Member created, one existing email skipped without a name change, and one invalid row rejected. The import history displayed only the aggregate 1/1/1 counts. No invitations or passwords were sent. This does not add an account-activation workflow.

## Public-release preflight (2026-12-15)

Source revision `706d368`; dependency lockfiles unchanged. Each database test
used a fresh MySQL 8.4.13 Docker container with synthetic accounts, isolated
schemas and a loopback app. The test containers were removed. No outbound mail
or real backup, account, database, or deployment was used.

- **Database restore:** source and restored SQL matched after canonicalizing an
  equivalent MySQL charset annotation. The restored environment quarantined
  archived sessions, remember and reset tokens, pending invitations, and queued
  recovery. Source SQL stayed byte-for-byte unchanged. Archived cookies received
  HTTP 401; fresh Fortify sign-in over loopback HTTP returned an Admin session.
- **Competing credentials:** two independent processes attempted a standard
  password change with the same initial credential. Exactly one committed;
  the prior session became unauthorized and the winning credential signed in.
  In a separate fresh rehearsal, concurrent redemption of one synthetic reset
  grant likewise produced exactly one reset and one rejection.
- **Asset rollback:** two distinguishable local asset builds were published
  A → B → A on one disposable server under a custom Portal prefix. The root
  redirected, the shell was private/no-store, the served entry matched the
  current artifact bytes, and old B assets remained available after rollback.
  This covers asset rollback, not production traffic or worker orchestration.
- **Dependency and publication checks:** Composer and both npm lockfile audits
  returned no advisories; Composer reported no abandoned packages. A targeted
  history scan checked 1,680 blobs for common secret formats with no matches.
  The commit address matched the author's public GitHub profile email. No
  remote was created or pushed as part of this preflight.

The evidence does **not** establish the behavior of a pending authenticator
challenge during credential rotation, races with authentication/rehash, or
full rollback with production caches and worker/traffic cutover. The public
push is still gated on the remaining scope; do not report production readiness.

### Follow-up: pending TOTP and cached process rollback

- The Fortify challenge event supplies the verified user instance after native
  rehash. The Portal keeps only its fingerprint on the current request, and
  accepts it for the pending session only if it still matches the current
  account. A missing or stale binding is denied without replacing it.
- The ordinary HTTP regression begins an authenticator challenge with an old
  bcrypt work factor, confirms native rehash, changes the password normally,
  confirms the old challenge is invalid, then completes a new challenge.
  Auth suites passed on SQLite and Docker MySQL 8.4.13 (15 tests and 522
  assertions on each); full Laravel suite passed with 238 tests and 2 skips.
- A separate A → B → A rehearsal switched complete local Laravel and Vite
  artifacts using per-artifact config, route, event and view caches, one shared
  disposable database, and separate serving and queue processes per stage.
  The worker processed a synthetic marker on each release, the existing session
  remained usable with the same application key, the custom-prefix shell
  returned the matched asset bytes, and health/unknown route checks passed.
  This closes the local artifact/process gate, not a production cutover drill.

### Follow-up: session CSRF contract

The OpenAPI contract uses one session XSRF header definition and typed client
adapters send that header as an operation parameter. The route inventory
verified every explicitly protected operation in both profiles (7 of 24
default, 27 of 47 configured). A negative check removed the requirement from
a throwaway contract and verified that the inventory failed. This is source
and local QA evidence; it does not validate a production proxy or mail provider.
