# 0002: Spatie role catalog and explicit application authorization

**Status:** Accepted. This supersedes the initial parity proposal. It is not an
upgrade procedure for a historical schema.

## Decision

Use Spatie's role and permission tables with Laravel's `web` guard. The
application owns its authorization policies; an assignment or the
`is_admin` provisioning flag alone is not authorization. Disabled and
setup-pending accounts cannot open the workspace. Avoid a second API guard,
automatic permission shortcuts, implicit grants, and wildcard Admin rights.

`PermissionCatalog` defines stable application capability keys and reserved
templates. The base Admin template owns all declared capabilities; there is
no default Member role. Platform roles and a selected team's role are
distinct scopes. Instance-wide platform management remains separate from
team authority; a team Admin role, a selected team, and a platform observer
are not interchangeable. Observing without membership does not grant team
writes or exports. Custom supplemental roles don't open the workspace on their own.

Spatie scopes grants, not application data. For team-owned routes, resolve
the authorized scope on the server and apply the same scope to reads and
writes. Re-check relevant write permissions and lifecycle invariants under
their locks. Session preferences, route IDs, and CSV inputs are not proof of
membership. See [optional Teams](0005-optional-teams-foundation.md),
[role definitions](../features/role-definitions.md), and
[team admission](../features/team-admission.md).

## Install and rollout

Choose the Teams mode before the first `php artisan app:install`. The
installation ledger records it and subsequent runs reject mismatches. Fresh
schema creation uses the normal Laravel migrations. There is no in-place
mode conversion or historical-schema import in the installer. Rehearse any
data cutover separately; keep a matching backup and deployment artifact.

Validate both modes on a disposable database, including denied access,
scope changes, revoked memberships, role assignment and continuity of the
last eligible administrator. Keep existing strong session, CSRF and
reauthentication controls. Test backups and worker/cache handoff before a
live authorization change.

### Standalone additive catalog synchronization

After a completed installation, edit
`api/app/Platform/Auth/Access/PermissionCatalog.php` for intentional changes
to the app's declared permissions or role templates. From `api/`, run
`php artisan sync:access` in a disposable rehearsal before production.
Production requires explicit `--force`.

The sync adds new permissions and the relevant reserved grants and missing
templates. It does not assign a role to users, replace persisted custom
definitions, prune old grants, change Teams mode, or migrate old application
data. Catalog removals, renames and intentional changes to existing
assignments require a separately reviewed data operation; do not improvise
them by rerunning the installer.
