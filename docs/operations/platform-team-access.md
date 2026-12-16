# Platform access and the team workspace

The first account created by `app:install` receives the protected **Super Admin** platform role. It has the reviewed application permission catalog. **App Admin** starts with portal, own-account, team observation, and diagnostics permissions; it cannot grant roles, invite to unrelated teams, or read the global user directory by default.

Platform assignments refer to exact registered Spatie role IDs and do not depend on membership in a business team. Spatie remains the source of grants. The initial default business team, when Teams are installed, has a separate team Admin assignment. To make an existing eligible account an App Admin, use `php artisan user:manage assign-role --platform-role=app-admin` from the authorized deployment console in maintenance mode. The issuing Super Admin must prove identity. Existing team roles, memberships and team permissions do not change.

## Switch Team

- A user with an eligible membership uses the role for that team and does not gain additional permissions from their platform role. A membership without Portal access is not a read-only bypass.
- Super Admin and App Admin can select an active team they do not belong to. MVP supports the same team directory **read only**, with an audit record containing actor, team, and request ID, not search terms or result data. No membership assignment, export, writes, role administration, invitation, team audit, or team inbox through this path.
- The switcher can return authorized admins to the application workspace. The selected team is a session preference; each request rechecks the requested team, current membership or observation grant, and active state. Separate application endpoints keep their own authorization.
- Teams-off stays application-only. Where the explicit team workspace is enabled, team role definitions and assignments are only served by routes with an explicit team and verified membership, not the legacy application URLs.

## Upgrade

Use maintenance mode, drain requests and relevant workers, and verify a pre-upgrade database backup. Migration `000064` registers the exact global role IDs and copies only previously effective instance admins; it does not trust the legacy flag by itself. An incomplete legacy catalog or unreadable installation marker aborts the cutover. Verify a known administrator's application access, same-team membership behavior, read-only observation, and Teams-off before reopening traffic. For rollback, restore paired previous code and database backup, not an invented reverse grant.
