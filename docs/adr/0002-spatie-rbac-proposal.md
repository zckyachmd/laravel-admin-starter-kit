# Spatie RBAC: preserve access before adding roles

**Parity rollout proposed; foundation only.** The starter kit targets Laravel 13 / PHP 8.4. The repository already locks `spatie/laravel-permission` **8.6.1**. Its Composer constraints accept PHP ^8.3 and Illuminate ^12 or ^13; no new dependency upgrade is required for this proposal. Use the existing Laravel `web` guard for web routes and cookie-authenticated JSON APIs. Do not populate a second `api` guard, direct user permissions or a wildcard administrator. The starter defaults to Spatie `teams=true` with one initial team after the permission schema is added. This does not open any cross-team administration.

## Permission matrix

Keep exactly two persisted roles initially: `admin` and `member`. Names below are a proposed code-owned permission manifest. Account eligibility, target state, and feature flags remain separate checks, never automatic permissions.

| Scope | Enabled Admin | Enabled Member | Disabled or setup pending |
| --- | --- | --- | --- |
| Password sign-in, configured second factors, logout | Existing behavior | Existing password behavior; no portal entitlement | No ordinary sign-in; existing scoped invitation acceptance unchanged |
| Portal shell and authenticated session endpoint | `portal.access` | No | No |
| Own profile/preferences/password/sessions and configured factor management | `account.manage-own` plus self scope and existing proof gates | No portal/account endpoint access | No |
| User directory and status history | `users.read` | No | No |
| User CSV export | `users.export` | No | No |
| CSV preview/apply and import history | `users.import` | No | No |
| Activate/deactivate an existing Member | `users.change-member-status`; never an Admin target | No | No |
| Issue a scoped setup invitation to an eligible imported Member | `users.invite-member` plus delivery and target gates | No | No |
| Access catalog, redacted activity, diagnostics | `access.read`, `activity.read`, `diagnostics.read` | No | No |
| Grant Admin or change role in a browser/API/import | No | No | No |
| Existing Admin grant CLI | A verified existing Admin acting through the drained operator workflow; not a role assignment permission | No | No |

Reset and invitation acceptance stay separately scoped to their existing eligibility checks, tokens and configuration. Preserve public landing/health, unrelated scheduling, account flags, and all current no-store, session, MFA and CSRF behavior.

## Migration and rollout

1. **Additive infrastructure:** publish the pinned package's migrations/config, match existing bigint user keys, seed the exact two roles and named permissions idempotently for the `web` guard and the default team. Cache changes must use a shared store and a key isolated per application. Do not modify live authorization yet. Seed defaults through `app:install` for a fresh database before granting first Admin; no implicit demo grants.
2. **Parallel source during migration only:** under a drained rollout, backfill default-team membership and exactly one default-team role from each current `is_admin` value, including disabled and setup-pending accounts without changing those flags. Any unexpected multiple/unknown assignments, absent role, or mismatch is an explicit reconciliation error. Inventory `is_admin` readers/writers: install, CSV import, invitation eligibility, Admin CLI, target protection, native TOTP/recovery, directory/export, and role projections. Keep legacy role writes and Spatie assignment atomic in their existing database transactions while processes/rollback versions coexist. Drain old writers before checking parity, and invalidate package caches/restart workers after changes.
3. **Cutover without expanding access:** use Laravel policies/Gates as the single app authorization entry. Disable Spatie's automatic permission Gate shortcut (`register_permission_check_method=false` in this pinned version); an explicit policy checks enabled/setup-complete eligibility and only then asks Spatie whether the account has the exact permission. This keeps a raw permission from short-circuiting the disabled/target checks. Unknown capabilities deny. Current gates and fulfillment checks must be reviewed individually; use contract tests to prove that the route-level split preserves existing decisions. Maintain the API's boolean `is_admin` as a projection for clients until a separately planned contract change.
4. **Human read-only catalog:** replace its current unsaved synthetic-user role probe with the actual seeded role permission names joined to the approved manifest and labelled in EN/ID. Do not return assignments, grant controls or direct permissions. Test published catalog against the persisted effective matrix; avoid a second authorization truth.
5. **Rollback:** keep the original flag and all current audit rows during the transition. If any writer cannot maintain parity, stop the cutover before resuming traffic. Restore data and the last tested app build together if authorization truth diverges; do not roll back to a commit that no longer enforces factors on enrolled accounts. Remove `is_admin` only in a later verified migration.

The existing operator CLI contract does not weaken: drained maintenance/console, acting Admin credential proof and current TOTP when enrolled, different enabled setup-complete Member target, database transactional target update + target-session/remember invalidation + redacted audit. Preserve the activity history and prohibit Admin demotion/disable/delete; no new operator abilities are implied.

## Teams-aware by default; one initial team

- **Immutable application config:** the kit ships `permission.teams=true` in `api/config/permission.php`. A developer may set it to `false` in a derived app **before** first installation to use non-teams mode. There is no prompt, new Artisan flag or runtime selection. `app:install` records the configured boolean in the durable first-admin install claim, atomically with the initial account. The installer does not adopt an existing pre-RBAC claim without a recorded mode. Reinstalls reject mismatches rather than rewriting the record. Any future active RBAC startup/request guard must validate the durable value before serving permissions. There is no conversion path. Teams-aware installations start with exactly one default team for the current single-team behavior; no team switcher or creation is part of this foundation.
- **Context is not tenancy:** persist verified memberships separately from a user's selected team; resolve the default or selected membership on the server. A missing, invalid or stale selection denies team-scoped requests until resolved. Set the Spatie team scope before route binding/policy checks, unload cached user role/permission relations when it changes, and clear original request context in a `finally` block, including worker jobs and exceptions. Queue jobs receive an explicit team, verify membership/authority as appropriate, and clear scope when finished. Do not trust team ID from URI, cookies, CSV, or session alone.
- **Data security boundary:** Spatie teams scope role assignments only; they do not scope user/record queries. A multi-team release needs explicit ownership and policy checks for each team-owned query, model binding, search, export, import, invitation, audit event and job. Existing instance-wide diagnostics and configuration do not become accessible simply because the actor is Admin of a team. Until this ownership matrix is approved, leave multi-team rollout off and preserve existing single-team behavior.
- **Role management across teams:** no implicit Super Admin and no copying authority from one team into another. Preserve existing operator-only promotion for the default team. Before multiple teams are available to users, decide who may create teams, approve membership, and appoint/recover team Admins; recommended initial rule is the verified, drained operator command with an explicit target team, a separately approved authority boundary and matching audit scope. A team Admin does not get authority to grant another team access by default. Do not change the existing global lifecycle flags or make account status editable by a team Admin until the global-vs-team lifecycle policy is approved.

## Before adding abilities or extra roles

Decide explicitly whether a separately managed operator identity is needed (none is required for this parity release), who may change roles or role templates, separation of duty and fresh-proof requirements, whether multiple roles per team are needed, and how to recover when all Admin factors are unavailable. Do not introduce a wildcard, operator web permission, bulk elevation, role editing, or new demotion until those decisions and a last-admin invariant are separately approved and tested.

## Acceptance

- Compare pre/post roles and enabled/setup states on disposable SQLite and MySQL; reconcile counts, grants, and only the initial Admin grant and no default role for non-admins; test cached routes and permission-cache invalidation across workers.
- Exercise the same portal session, account, directory, status, invitation, CSV, access catalog, activity, and diagnostics entry points as Admin, Member, disabled and setup-pending synthetic users, including documented unavailable feature flags.
- Verify a normal CLI grant retains both proofs and changes only its eligible target with one matching audit row and revoked target sessions. Verify ordinary Member imports/invitations never grant Admin.
- Verify default-team behavior remains unchanged and multi-team selection never shares permission relations or data across two approved synthetic teams, including successive requests/jobs on one worker. Confirm a default fresh install stores true, an explicitly overridden fresh installation stores false, reinstall is idempotent, and changing the configured value rejects reinstall (and the future active RBAC runtime) without rewriting the saved setting. Restore must preserve the saved mode; no cross-mode conversion is supported.
- Verify public landing/health, native MFA, configured reset and passkey behavior stay unchanged. Explicitly check policy/capability missing cases deny rather than fall back to a hidden grant.

References: repository Composer lock; [Spatie single-guard guidance](https://spatie.be/docs/laravel-permission/v8/basic-usage/multiple-guards); [permission cache and seeding](https://spatie.be/docs/laravel-permission/v8/advanced-usage/cache); [Spatie teams installation and context switching](https://spatie.be/docs/laravel-permission/v8/basic-usage/teams-permissions).

### Additive catalog checkpoint

The installer can now create the pinned Spatie schema and reconcile only the initial Admin-only catalog. In teams mode, seed one default team and record only a default-team membership for the legacy accounts. In non-team mode, no team table or team pivot column is created. The installer rejects a schema/config mismatch before claiming mode or seeding, even if someone ran plain migrations and no first administrator exists yet. A catalog seed validates the migratory shape and stored mode again.

### Required Portal authorization

A Portal request needs a reconciled Spatie catalog, the exact Admin role with `portal.access` and the requested capability, and default-team membership when teams are on. The account must also be enabled and setup-complete. The legacy `is_admin` field can restrict access, but never grants access on its own. There is no bypass flag. Roles are queried in explicit scope without changing process-wide team state; the package's automatic Gate shortcut remains off.

The installer refuses an existing pre-RBAC claim without writing its mode or migrating that database. Existing historical data requires a deliberate migration or a clean installation; the normal installer is not a compatibility path. For supported installs, rerunning it preserves the recorded mode and never restores removed role assignments or permissions. Use `sync:access` for reviewed additive manifest updates or the operator recovery procedure for authorized assignments.

### Catalog customization and next policy step

The installer validates the catalog before any installation writes. Edit `api/app/Platform/Auth/Access/PermissionCatalog.php` to maintain built-in permission keys and default role templates. This is application data, not Laravel configuration. `PermissionCatalog.php` resolves grouped declarations to stable capability keys and validates the catalog. `Actions/Access/SyncAccessCatalog.php` applies additive synchronization; a catalog edit should not require changing the sync action. Admin is the only built-in role and holds every declared capability. New non-admin accounts have no default role; the Member label describes an account type, not a role or permission grant. A reconciled catalog needs at least one enabled, setup-complete Admin with a credential. A derived app may declare extra permission names and named role templates, but the installer does not assign those roles to existing users or overwrite an already persisted custom template on repeat runs. The separate custom-definition feature does not implicitly assign users or change Admin policy.

The Portal requires `portal.access` and application-owned Laravel Gates for `account.manage-own` (own-account endpoints), `users.read` (directory and status history), `users.export`, `users.import` (preview, apply and import history), `users.change-member-status` (eligible Member targets), `users.invite-member`, `access.read`, `activity.read` and `diagnostics.read`. Apply the same conditions at the boundary and again with the locked actor for writes. Keep existing feature/config/target validation, the outer portal gate, and testing parity for both modes. Do not use an automatic package grant or accept extra role assignments implicitly.

### Action permissions

The same default-team gate now additionally requires exact named permissions for the existing portal controllers, on every request. Account routes share `account.manage-own`; directory/status history, export, import, Member status changes, and invitations have separate permissions. Access catalog, activity, and diagnostics are independent. Existing authenticated `portal.access` remains necessary, role definitions by themselves grant nothing, and the operator promotion command is not a portal permission. Actions already using a transactional refreshed actor now re-check the corresponding permission there.

### Supplemental role assignment

`PORTAL_ROLE_ASSIGNMENTS_ENABLED` is off by default and additionally requires reconciled, enforced Portal RBAC and a full Admin. A non-admin account may have at most one existing custom role in the installed default scope; no role is assigned by default. The initial allowlist is a nonempty subset of `users.read`, `access.read` and `activity.read`, drawn from the configured catalogue. These recorded grants **do not grant the user Portal or endpoint access**. There is no custom-role inheritance, global team, system role assignment, or cross-team context selector.

The role picker read and both mutation endpoints retain same-origin/no-store protections. Assign/revoke require a fresh password and native authenticator proof when enrolled. The mutation locks accounts and the installation marker shared with role edits. It records actor, target, role, action and time in the same transaction and does not alter account flags or sessions. Assigned definitions remain locked by the role editor. Revoke an existing custom role before operator-only Admin promotion; there is no shortcut from the role picker.

### Standalone additive catalog synchronization

After editing the manifest, and once the installer has reconciled the original schema and recorded readiness, run `php artisan sync:access` from `api/` to add newly declared permission rows, their reserved Admin grants, and absent manifest role templates. In production this maintenance command requires an explicit `--force`. Use a verified backup and test the derived manifest in a disposable copy before a live change. Do not run this command concurrently with installation or role reconciliation.

The standalone command does not call `app:install` or its legacy reconciliation seeder. It does not add, delete or move teams; mutate users, account flags, direct user permissions, role assignments or team memberships; update readiness; or prune prior permission/template rows. Existing templates are never overwritten. A name collision with different existing grants, changed team mode, missing catalog readiness, an unexpectedly missing existing Admin grant or a manifest that removes an existing Admin grant aborts the complete transaction. Use a separately reviewed migration for renames, removals or deliberate changes to existing templates; rerunning the installer is not a substitute for reviewing a live assignment reconciliation.

Existing installations: the Member retirement migration removes only the old empty `web` role in the installed default scope and its assignments. It preserves accounts, account status, custom role assignments, and team membership. The migration stops if the old role has unexpected grants, associations, or audit history; do not force it through. Take a backup before upgrading and restore it for a full downgrade.
