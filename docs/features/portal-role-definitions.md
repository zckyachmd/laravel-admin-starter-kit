# Portal custom role definitions

This feature is separate from access assignment and Admin grants. It does not change effective account permissions, give Members portal access, create assignment/deletion endpoints, or expose the operator-only Admin grant command.

To expose these three admin routes deliberately, set `PORTAL_ROLE_DEFINITIONS_ENABLED=true` only after the existing `permission.enforce_portal_access` workflow has been approved and reconciliation has marked readiness. Keep it off if the original installed Spatie teams mode or default team cannot be verified. With teams enabled, only definitions for the default portal team are available; with teams disabled, only the `web` guard is in scope. There is no browser team switching.

- `GET /api/v1/access/roles` returns system and custom role definitions, the permitted custom permission names, and whether the signed-in Admin needs a fresh authenticator code.
- `POST /api/v1/access/roles` creates an unassigned definition and `PATCH /api/v1/access/roles/{role}` edits an unassigned definition. Both require the current Admin password, then a fresh native TOTP code if any authenticator state is present, plus normal session/CSRF protection.
- The reserved Admin and Member definitions and all configured templates cannot be modified here. Existing custom definitions with assignments or nondelegable privileges cannot be edited here. Catalog validation requires the existing Admin role to retain all configured permissions. New custom definitions accept only explicitly delegable names from the catalog, never portal-entry, diagnostics, system management, role management, or future unreviewed permissions.

Audits are written atomically with changes and contain actor ID, role ID, action, changed-field flags, permission counts and time. They do not store text names, passwords, TOTP values or request payloads. No-op edits write no extra audit row.
