# ADR 0005: Optional team ownership and scoped roles

**Status:** Accepted. Foundation and a read-only Users slice are exercised in isolated fixtures; no live multi-team routes or switcher are enabled. It extends the install contract in [ADR 0002](0002-spatie-rbac-proposal.md).

## Decision

Teams provide an optional data and authorization boundary, not a second identity system. One account can belong to several teams; the application owns team lifecycle and membership. Spatie remains the only source of role grants and effective permissions. Laravel policies still check ownership of the requested record. Teams does not imply separate databases, domains, authentication, or settings everywhere.

- **Teams off:** the derived app sets `permission.teams=false` before the first install. Use account-scoped resources and instance-wide roles as applicable. No teams schema, selector, implicit team, or team ID in instance-wide operations.
- **Teams on (starter default):** installation records the mode and creates the initial team. Later teams are real scopes, not copies of the default team at authorization time. Install/reinstall must not convert mode, reset grants, or restore revoked assignments. Refuse mismatches. No legacy dual reads/writes. Changing an installed app to another mode is a separate deployment/data project.
- A derived app chooses which **modules** have team-owned data. It declares ownership explicitly; adding Teams must not move instance settings or account security into a team. Do not introduce a tenant abstraction or a second API just to support the matrix below.

## Roles and permissions

The access catalog defines stable capability codes (for example, `users.read`) and the system Admin template, not custom grants. Codes are common across the installation; permission **sets** attached to individual roles may differ.

| Scope | Role display name | Role ID | Grants (illustrative) |
| --- | --- | --- | --- |
| Design team | Editor | 21 | `articles.read`, `articles.edit` |
| Support team | Editor | 42 | `articles.read` only |

Use a unique normalized role key per team and guard in Teams mode, or per guard with Teams off. Role IDs identify records and grants; labels are not policy inputs. Route and write queries must check both ID and ownership. Do not create global templates that automatically apply in team mode. A newly created role grants nothing until assigned to an eligible member within the same scope. Reconcile system grants deliberately; `sync:access` must not replace custom grants. No direct user permission, wildcard, global team-admin bypass, or fallback to a role in another team.

The current Portal uses explicit queries against Spatie tables for the default team; the production `User` model does not use `HasRoles`. The package-and-schema fixture proves role semantics only. In the foundation phase, make one scoped authorization path the owner of effective grants for both account reads and worker batches; do not enable Spatie's automatic Gate shortcut in parallel with the current checks. Revisit whether native package relations can replace the written queries, including bounded batch checks, before keeping either implementation.

Separate the **deployment operator** (instance lifecycle, team creation/recovery, global account disable) from **team Admin** (team-local management). Initial recommendation: only the operator can create/archive a team or appoint/recover its system Admin; team Admin may manage member enrollment and custom roles within its own team, never delegate beyond permissions it can assign. Protect the last active, setup-complete system Admin per active team when removing membership, changing role, archiving, or disabling an account. Check all affected teams on global disable in one transaction; fail without partial changes. The current reserved-Admin/legacy eligibility checks remain in place until the scoped replacement is tested and explicitly activated.

## Request context and lifecycle

1. Return only the signed-in account's active memberships in the session/bootstrap contract. The session stores a preferred team ID, not a grant. The first eligible team is a UI selection convenience only; if a requested team is no longer valid, return a scope error and prompt selection rather than retrying a write against another team.
2. Give team-owned requests an explicit team identity (proposed: a consistent route segment `/api/v1/teams/{team}/…` with scoped bindings). Keep instance and account endpoints outside it. An explicit request scope, verified against membership every time, avoids tab A writing to tab B's team after a session preference change. Switching teams does not require signing in again.
3. Resolve session, verify membership and team status, then set Spatie's scope before the relevant bindings and policy checks. Clear role/permission relations when switching and restore scope even on errors. Apply the same limits to queue workers and private-channel authorization; no session-based scope in jobs. Recheck eligibility before side effects. Never treat the team identifier alone as proof of access.
4. Cache by account and team ID, never by team name. When scope changes, cancel old calls and clear team-scoped queries, selections, and subscriptions. Do not paint data returned late for the previous team. If membership is revoked or the team archived, fail closed on the next authorization and dispatch. Socket events should carry only invalidation hints, not protected content; authorization of any follow-up data read stays server-side.
5. Team-off hides Teams UI; team-on exposes switcher only for eligible memberships. A signed-in account with zero eligible memberships has a clear no-access/request-access path, not a fake default team.

## Module ownership

| Module | Scope and rule |
| --- | --- |
| Account, MFA, sessions, preferences | Account/instance. Switching teams does not create a new identity, log the user out, or change personal preferences. |
| Users | Accounts and global status are instance-owned. Team directory shows that team's memberships only. Remove/suspend a membership locally without disabling the account globally. |
| Roles & access requests | Team-owned when Teams is on; instance-owned otherwise. Requests target a team, have at most one pending per account/scope, and resolution is not an automatic grant. |
| Invites, import & export | Team-owned when Teams is on. Reuse existing identities without leaking account existence across teams. Scope previews, runs and download queries; no implicit cross-team membership or grants. |
| Settings | Keep instance settings instance-owned. Add a team setting only when the consuming module has genuine per-team behavior. |
| Notifications | Instance-wide broadcasts require explicit instance authority. Team broadcasts use real current membership; role broadcasts use role ID plus owning team; user targets require explicit authority. Store scope with each team delivery, dedupe by dispatch/scope/recipient, and revalidate before fan-out and push. Keep global notifications distinct from the active team's inbox/cache; read state must not cross scopes. Keep personal Web Push preference and minimize notification payload exposed outside the app. |
| Activity and audit | Keep `activity_log` and `audit_log` separate. Record server-derived team ID for team actions, null for truly global/account actions. Team views return only their scope; global operator events must not leak into them. Keep request correlation, redaction and existing audit transaction guarantees. |
| Dashboard, search & business records | Team-owned projections use the same ownership rules as direct reads. Put team ownership in queries, keys/indexes, and policies, not just sidebar filtering. |

## Current rollout boundary

The forward migration adds archival state only to installations with Teams. The request middleware and scoped grant resolver are verified by fixture routes, as is the read-only Users directory. Nothing is mounted on public application routes yet. Keep the existing default-team routes and current permission check unchanged until the remaining team-owned reads, writes, jobs and realtime channels share the same validated scope.

## Delivery sequence and gates

1. **Foundation:** fixtures for mode off, on with one team, and on with two. Implement explicit team context and membership lifecycle. Prove two same-name roles with different grant sets on SQLite and MySQL before adding front-end switching.
2. **Core module cutover:** Users, Roles, access requests, invite/import/export, audit and notifications. Wire each to the scope matrix. Catalog lint, rollback checks and API contract generation are required. Phase by module in implementation, but never expose a second team in deployment while any reachable team-owned path remains unscoped.
3. **UI and rollout:** session capability + switcher, clean query/subscription transition, clear permission-loss UX. End-to-end two tabs, two teams, desktop/mobile, with no relogin and no previous-team data. Verify real push/worker behavior in preview. Cut over with documented operator authority, backup, schema/data checks and no permanent compatibility paths. Keep single-default behavior until these gates pass.

Minimum regression matrix: same role name/different grants; ID from wrong scope denied; role grant removal and membership loss during navigation or queued delivery; cannot remove last eligible Admin, including concurrent updates or global disable; switched/out-of-order tab requests; consecutive jobs after exceptions with no residual team context; fail-closed when no team valid; Teams-off fresh install, idempotent reinstall and mismatch rejection; per-team notification audiences, counts and audit attribution; global/account endpoints remain unchanged.

References: [Spatie v8 Teams](https://spatie.be/docs/laravel-permission/v8/basic-usage/teams-permissions), [role permission semantics](https://spatie.be/docs/laravel-permission/v8/basic-usage/role-permissions), and [cache behavior](https://spatie.be/docs/laravel-permission/v8/advanced-usage/cache).
