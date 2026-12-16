# Scope and order

| Phase | Deliverable | Gate |
|---|---|---|
| 0 | Clean repository, locked dependencies, typed health, same-origin build/serve, docs | Fresh install, audits, tests and runtime smoke on one origin. |
| 1A | Identity: Fortify sign-in/logout, secure first admin, session/CSRF, feature guards | Verified server and browser path, account disabled/invalid/session-expired handling. |
| 1B | Portal shell: React route composition, accessible sidebar/topbar, EN/ID, UI tokens | Local fixtures, responsive keyboard/empty/error testing. No fake admin or business stats. |
| 2 | Account: profile/consent, avatar, preferences, password/security, TOTP/passkey/recovery/session revoke | Authorization, no-store, real WebAuthn checks, expiry and disabled-feature matrix. |
| 3 | Users/Roles, navigation, settings, guides | Last-admin protection, access catalog, filter/export scope, audited writes. |
| 4 | Activity/audit, CSV export, operator diagnostics | Redaction, retention, permissions and queued jobs tests. |
| 5 | Backup/restore and release handoff | Restore DB/files in disposable target, independent review and repeatable install. |

Optional landing is not on the phase 1 critical path. Out of scope: CMS, tenant/SSO, large framework abstractions, live-data migration, or an SSR runtime in this baseline.

## Directory export

- The same-origin directory CSV endpoint is available to enabled administrators. It applies the directory filters, includes only name, role and status, and rejects exports above 1,000 matching accounts before sending a file. See the [admin guide](../guides/portal.md). Each instance export reads those fields together in one bounded database statement, then writes the file. Separate downloads can reflect later changes.

## Instance directory onboarding

- Instance CSV import and invitations to activate an account are retired. Team invitations are a distinct flow for existing active accounts. Historical audit evidence and CSV export remain available. Future import has no committed design.

## Operator diagnostics

- Enabled administrators can check if the application responds. Database health is explicitly not checked. See [operator diagnostics](operator-diagnostics.md).

## Review gates

- Keep mail delivery on test transports unless the operator deliberately enables and verifies live delivery. Exercise account recovery, MFA and passkey flows before enabling them for real users.
- Keep authorization explicit. Visual or navigation changes do not expand workspace access or expose contact details in audit exports.
- Review UI changes against the [visual baseline](../design/visual-parity.md). Release verification, including a restore into a disposable environment, is a separate gate.

### Portal focus and fullscreen

Inside a signed-in Portal, use Alt+Shift+K (⌥⇧K on Apple keyboards) to toggle fullscreen.
The shortcut is listed in Help alongside other global shortcuts. The browser enters fullscreen and
the Portal hides its navigation chrome; the current page and its data stay in place.
The same shortcut or the browser's Escape restores navigation and focus.
There is no exit button or reminder in native fullscreen. When browser policy prevents
fullscreen, the Portal labels the chrome-only version as Focus mode and keeps a visible exit. The app does not take over Escape while
an input or dialog is active, though the browser may still exit native fullscreen.
The mode isn't saved across reloads, does not lock the device, and does not change permissions.

## Access requests

The no-access screen uses the server's `can_request_team` capability to offer team selection. Team Workspace may be enabled while requests to teams are disabled; in that case eligible users can still submit an application-level request. An empty team request history is not a capability signal.

## Portal notifications

A committed access request can enqueue a generic notification for eligible
reviewers. The inbox is account-owned and scoped to the current workspace.
It returns the latest 25 entries and total unread; marking one read is
idempotent. The browser retains authorized rows in workspace memory only.
Transient request failures can retain those rows, while an authorization
failure clears them.

Reverb sends private invalidation hints, not notification contents. Device
push requires a supported browser, opt-in and account preference.
See the [realtime decision](../adr/0004-realtime-portal-inbox.md) and
[notification delivery](../development/notification-delivery.md) for the
transport and queue guarantees.

### Portal team in the sidebar

When the team workspace is enabled, the sidebar and mobile menu use the
authenticated session to show the selected context. An application administrator
starts in **Application** (`active_team_id: null`) unless a valid team was
explicitly selected. A team-only user enters an eligible team instead. The
switch does not change the authenticated account, add a membership, or grant a
role. No switch is shown when Teams is disabled. A deployment with team
permissions enabled but the team workspace turned off can still display its
existing default-team label without enabling switching.

Theme changes in an authenticated workspace repaint immediately and save in the background. A failed save restores the last server-confirmed appearance. Other preference values remain confirmed-only, and the client serializes preference writes so one in-flight change cannot overwrite another.

Authenticated workspace navigation hints are computed in the current validated
scope by the session API and replaced on a successful team switch. They only
control visible links; protected endpoints still enforce their own policies.
