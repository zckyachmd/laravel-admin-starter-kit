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

- The same-origin directory CSV endpoint is available to enabled administrators. It applies the directory filters, includes only name, role and status, and rejects exports above 1,000 matching accounts before sending a file. See the [admin guide](../guides/portal.md).

## Instance directory onboarding

- Instance CSV import and invitations to activate an account are retired. Team invitations are a distinct flow for existing active accounts. Historical audit evidence and CSV export remain available. Future import has no committed design.

## Operator diagnostics

- Enabled administrators can check if the application responds. Database health is explicitly not checked. See [operator diagnostics](operator-diagnostics.md).

## Verified checkpoint

- The install, sign-in, account and directory baseline is running on the same origin. Verified features include browser sign-in/sign-out, profile display name, password change, own-session review/revocation, saved language/theme, and activate/deactivate for non-admin accounts. See [verification evidence](../operations/baseline-evidence.md).
- Keep invite or reset mail limited to test transports until delivery settings have been explicitly configured. Do not expose account recovery, enrollment, MFA, or passkey controls before their end-to-end paths are verified.
- Keep permission design explicit: use the existing administrator gate until a role and permission catalog has a product decision. Do not add open registration, expose account contacts in audit exports, or change who can enter the workspace as a side effect of design work.
- Keep export and release evidence separate from visual parity. Record a verified restore into a disposable environment before considering production readiness. Visual parity is a later review against the [legacy UI reference](../design/portal-ui-review.md), using shared primitives and a single semantic palette.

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

V1 inbox records one generic event per eligible reviewer only when a Portal access request is newly accepted. The notification contains no request reason, identifier of the requester, or grant. Its receiver must currently have the existing access-review permission within the active Portal authorization scope to read it. Entries are account-owned; list returns the latest 25 and total unread, and marking read does not change the original read time on retry. A pending duplicate or rolled-back request does not generate more entries. Notification creation commits with the request and audit; optional transports consume the after-commit event and must separately verify delivery eligibility.

The client keeps the last successful inbox only in the signed-in workspace memory. Reopening the panel renders it immediately and revalidates through the normal authorized API. A transient refresh failure keeps the previous contents and offers a retry; an authentication or permission failure clears them. No inbox data is written to browser storage or prefetched in the background. Device notification availability follows the same workspace-only pattern: reopening keeps the last result while checking browser permission and the server registration again. Device activation still requires an explicit click.

The notification panel keeps a stable heading and close action while it loads. Only an unverified inbox shows the row skeleton, delayed 160 ms; device controls wait for a real availability result instead of flashing a second loading message. The mobile sheet scrolls its body rather than moving the heading.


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
