# Portal passkeys

Authenticated administrators can enroll, test and remove their own passkeys. The feature is off by default. Passkey login and general step-up are not enabled by account management; passwords and existing TOTP requirements are unchanged.

## Deployment configuration

The portal supports authenticated passkey enrollment, a same-account check, and removal behind an explicit option. Application settings live under `auth.passkeys` in `api/config/auth.php`; the vendor package settings are separate. Use `AUTH_PASSKEY_ENABLED=true`, canonical `APP_URL` and `AUTH_PASSKEY_ORIGIN` that match exactly, `AUTH_PASSKEY_RP_ID` equal to that origin's hostname, and a stable, separate `AUTH_PASSKEY_USER_HANDLE_SECRET` of at least 32 bytes. Require HTTPS and secure session cookies for deployments; plain HTTP is accepted only on localhost in local/test. Disable app debug and use the application database for sessions and a shared database or Redis lock store. Configure trusted proxy handling if the application is behind TLS termination. A mismatched request origin does not get the feature; changing RP ID or losing the stable handle secret may require re-enrollment. Review and deploy separately; the default is off.

Only the signed-in enabled administrator can access their passkeys. Enrollment and deletion require the current password. Native ceremonies expire after 60 seconds and are bound to the same account and session; changing the password or authenticator state cancels pending ceremonies. Registration requires a discoverable credential and user verification. Checking a key uses the same-account credential list and native verification, and does not set any general password-confirmation marker, change privileges or modify how anyone signs in. The API lists only the name and date metadata; do not record native credential payloads. Removing a passkey does not change password or TOTP behavior.

## Product browser verification

 the built, configured-prefix portal ran in an isolated Chrome Guest session with one disposable CTAP2 virtual authenticator (resident and user verification enabled) and a synthetic admin. The Indonesian dashboard enrolled a key after password reconfirmation and showed it in the list, successfully verified that key against the same account, removed it after password reconfirmation, showed the empty list, then signed out. Other Guest virtual devices were cleared before the passing run. The test device, Guest window, loopback listener, and disposable database/assets/configuration were removed. No passwordless sign-in or real deployment was enabled or tested. Physical authenticators, Safari, deployment proxy configuration and device-bound recovery and live MySQL configuration require verification for the target deployment.

## Design and maintenance

The Portal reuses the native ceremony implementation supplied by the Laravel Passkeys dependency pinned in Composer. The stock Fortify and package routes are not enabled. Keep the protected, explicit routes and the same-account verifier; do not turn a successful check into authentication or general step-up. Keep user verification, CSRF, rate limits and session locking in place when updating the dependency. When asserting rollout readiness, record test coverage for the actual origin, devices, database and proxy.

Back up the database and keep the configured user-handle secret stable and separate from the app key. Disabling the feature hides controls and stops its routes without deleting credentials. Do not log authenticator payloads or recover them from failed requests. Re-enrollment may be required if the relying-party host or handle secret changes.

## Historical native package proofs

These isolated proofs predate the Portal management integration and did not mount a login route.

### Native Chrome virtual-authenticator enrollment · 2026-12-15

Enrollment passed on the Mac in Chrome Guest using DevTools' CTAP2 virtual authenticator with resident credentials and user verification enabled. The isolated loopback harness used one fictional enabled administrator, the application's normal sign-in, a separate recent password confirmation, and session-bound single-use registration options. An explicit browser click called `navigator.credentials.create`; the pinned package parsed the result and validated it through `StorePasskey`. Independent read-only verification returned only **one stored row** and **ownership by the exact enabled fixture administrator: true**. No credential payload or identifier was recorded in this evidence.

The guest window was closed, the loopback listener was stopped, and the only fixture credential, disposable database, scratch settings, and harness files were removed. This proves native **enrollment only** for the pinned package and the virtual Chrome device. It does not prove passkey login, generic password confirmation, physical-device/Safari behavior or rollout readiness. Application passkey routes and production remain unchanged.

### Native Chrome virtual enrollment and sign-in · 2026-12-15

The isolated Mac Chrome Guest harness was rerun against detached application baseline `daf7999`, using the configured `console` portal prefix. One fictional, enabled administrator without an enrolled second factor signed in and reconfirmed the fixture password. Chrome's DevTools CTAP2 virtual authenticator enrolled one resident passkey with required user verification, then the administrator explicitly signed out. The same Guest window selected the fictional account in Chrome's passkey chooser. The browser called `navigator.credentials.get`; pinned `GenerateVerificationOptions` and `VerifyPasskey` accepted the assertion for the exact fixture. Laravel's native web guard rotated the session; the protected portal dashboard and limited exact-owner evidence returned HTTP 200. A separate read-only database check returned only: one passkey, expected owner true, and `last_used_at` present.

This proves only the pinned native enrollment and subsequent assertion for the fictional non-TOTP administrator in the isolated virtual Chrome setup. It does not decide passkeys' interaction with existing TOTP, production login/step-up, recovery, deletion, physical authenticators, Safari or rollout. No application routes or real credentials were changed. The Guest window, localhost process, scratch checkout, synthetic credential database, private configuration and logs were removed.

## Optional passkey sign-in

Passkey sign-in is a separate opt-in (`AUTH_PASSKEY_SIGN_IN_ENABLED=false` by default) and also requires a valid passkey management configuration. Keep login with password available. Only active administrators who completed setup and have no authenticator enrollment state, including partial enrollment or recovery codes, may sign in this way. If any of those states exists, the user follows the ordinary password flow and completes an authenticator challenge when required. User verification is required by the native passkey request.

The server verifies eligibility and the selected credential before starting an authenticated session. Each later portal request rechecks policy for passkey-issued sessions, including whether that exact credential still belongs to the account. Removing the key or turning off passkey sign-in ends access from that key without invalidating password sessions.

Local proof used a disposable Chrome Guest virtual authenticator with resident credentials and user verification. A fictional administrator enrolled a key, signed out, used the browser's passkey picker to open the dashboard without a password, then removed that key with password confirmation. Reload returned to sign-in. No physical-device, hosted origin, or real-user test was performed.

The final `ffd1c01` Mac Chrome Guest check also used a synthetic administrator who enrolled a passkey and then TOTP from the Portal. After sign-out, selecting that passkey stayed on sign-in and showed the password/authenticator fallback. The normal password flow then required a fresh TOTP before opening the dashboard. The temporary browser, key, server and database were removed. Integrated QA passed 181 PHP tests (2,340 assertions; one SQLite skip), 166 web tests, and 25 focused Docker MySQL 8.4 tests (559 assertions), as well as the build, contract, static checks and same-origin HTTP smoke.
