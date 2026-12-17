# Users directory

This feature manages accounts in the application directory without changing the active team. Team membership management has its own feature under [Teams](../teams/). Application-level roles and team roles have different scope. The Roles route composes the existing role-management components here; Teams owns team membership and does not reuse the instance directory. Move role components only with a concrete ownership change, not as part of a folder rename.

| To change | Start here |
| --- | --- |
| List route and typed user-detail parameter | [List route](../../routes/_workspace._users.users.tsx), [detail route](../../routes/_workspace._users.users_.$userId.tsx) |
| Search, filter, page/cursor mode and focus return | [Users directory](pages/users-directory.tsx), [query hooks](hooks/use-users-query.ts), [query parameters](api/users-api.ts) |
| Table and contextual actions | [Directory results](components/directory-results.tsx), [row menu](components/directory-row-menu.tsx) |
| User drawer and history | [User detail](pages/user-detail.tsx), [user history](components/status-history.tsx) |
| Account status mutations | [Status dialog](components/change-user-status.tsx) |
| CSV/XLSX | [Export menu](components/users-export-menu.tsx), [export lifecycle and operations](../../../../docs/development/user-exports.md) |

The list defaults to cursor loading; the same server-backed search and filters also support page mode. The detail URL retains the list context for navigation back. Keep query scope account-bound and permission-sensitive, and keep all writes authorized by the API.

After confirmed API recovery, reconcile only the active directory when its realtime subscription is not live. Do not poll, replay a 429 automatically, or retry a rejected cursor. The rejected-cursor state keeps loaded rows until the operator starts over. Presence expires to Unknown; it does not become an inferred Offline.

Team filters and labels include only teams where the actor is an active member with directory read permission. Observer access stays on the separate team directory route. Totals are computed before list filters; setup is separate from active and disabled counts. Directory security indicators are booleans, not credentials.

Status changes require a category and an explanation. Deactivation ends active sessions; activation does not restore prior sessions. The History tab projects supported persisted events, not synthetic changes. The API scopes the feed to the selected account and applicable event/reason permissions. Session outcomes do not imply a field change. Export is queued and downloaded through the application inbox after completion; do not describe it as an immediate download or add a public storage URL. CSV and XLSX preserve filter and sort, cap at 1,000 rows, and omit emails, team membership and authentication details.

Use the [Users directory design pattern](../../../../docs/design/patterns/users-directory.md) and [test guide](../../../../docs/development/testing.md) for new work or handover.
