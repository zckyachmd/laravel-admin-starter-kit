# Scope and order

| Phase | Deliverable | Gate |
|---|---|---|
| 0 | Clean repository, locked dependencies, typed health, same-origin build/serve, docs | Fresh install, audits, tests and runtime smoke on one origin. |
| 1A | Identity: Fortify sign-in/logout, secure first admin, session/CSRF, feature guards | Verified server and browser path, account disabled/invalid/session-expired handling. |
| 1B | Portal shell: React route composition, accessible sidebar/topbar, EN/ID, UI tokens | Local fixtures, responsive keyboard/empty/error testing. No fake admin or business stats. |
| 2 | Account: profile/consent, avatar, preferences, password/security, TOTP/passkey/recovery/session revoke | Authorization, no-store, real WebAuthn checks, expiry and disabled-feature matrix. |
| 3 | Users/Roles, navigation, settings, guides | Last-admin protection, access catalog, filter/export scope, audited writes. |
| 4 | Activity/audit, CSV/XLSX import/export, operator diagnostics | Redaction, retention, bounded files, permission and queued jobs tests. |
| 5 | Backup/restore and release handoff | Restore DB/files in disposable target, independent review and repeatable install. |

Optional landing is not on the phase 1 critical path. Out of scope: CMS, tenant/SSO, large framework abstractions, live-data migration, or an SSR runtime in this baseline.
