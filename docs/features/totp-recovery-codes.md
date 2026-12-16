# TOTP backup codes

One-time backup codes let an enrolled Admin sign in when the authenticator is unavailable. This is not an operator bypass. The [deployment opt-ins](admin-totp-enrollment.md#deployment-opt-in) default to off. The independent local preview requires a loopback origin, debug disabled, and synthetic data.

- Initial enrollment issues one pending set after password and authenticator proof. On an already enrolled account, rotation requires an authenticated session and freshly re-entered current password; old codes cease working on commit. Only the creating response may display the replacements. Do not implement an endpoint that reveals the saved set. `POST /api/v1/account/totp-recovery-codes` returns replacements once under the existing no-store API policy; the portal keeps this list only in mounted component state until acknowledgment, sign-out or navigation.
- Consume exactly one code from Fortify's encrypted storage under an account row lock, after a live pending password challenge for the same credential state. No raw-code replacement event. `POST /api/v1/auth/two-factor-recovery` establishes the session only after committed consumption, then rotates the session identifier. The limiter, first-party CSRF and pending-state guards apply.
- Publish no code to URLs, logs, telemetry, diagnostics, account serialization, or audit trails. The portal uses a private, no-store response and drops the temporary list on acknowledgment or navigation. Store the codes privately offline. Rotating invalidates previous sets. Self-service does not help when both the authenticator and backup codes are lost. An audited operator recovery process with separate identity verification still needs policy approval before production enrollment.
- The SQLite HTTP-kernel suite exercises real cookie/CSRF login, native challenge, rotation, then password + backup-code sign-in. Before mounting anywhere beyond the isolated local pilot, still verify concurrent use and rotation on disposable MySQL with independent connections, cache and flag behavior, and live browser confirmation/backup-code sign-in in both languages. The sign-in alternative and dashboard card are shown only when the server reports the local capability. Use a synthetic isolated account. No real account, SMTP, or deployment is part of this proof.

### Native browser QA

The exact integrated candidate `f7016c3` passed an isolated Mac browser check using only synthetic data and SQLite. A confirmed administrator signed in with a password and native authenticator, used the next authenticator time step to rotate the backup set, and acknowledged the one-time list; the list no longer appeared. After sign-out, password sign-in showed the recovery-code alternative. One backup code opened the protected dashboard, did not re-display the list, and sign-out succeeded. The loopback listener, synthetic database, authenticator fixture and build output were removed after review. No codes or fixture credentials are part of this record. This check does not cover MySQL concurrency or production behavior.

Docker MySQL 8.4.13 verified the same runtime code in candidate `f8ab809`: five focused tests, 172 assertions. The disposable container and database were removed. This historical evidence used only the isolated preview; no production feature was enabled.

Sessions rotated after enabling or disabling TOTP carry the credential revision
committed by that operation. A later TOTP change or operator reset invalidates
replacement sessions from earlier revisions, even if their HTTP responses
finished late. Existing sessions are still removed in the credential
transaction. This does not change ordinary sign-in, session rotation for other
actions, or the treatment of requests already in progress. Run the
`add_mfa_revision_to_users` migration before serving the updated API.
