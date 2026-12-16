# ADR 0006: Portal is the workspace, not a domain prefix

**Accepted.** The signed-in workspace and the decision to enter it are the **Portal**. `PortalLayout`, Portal shell/navigation, `PortalPaths`, Portal module visits, Portal access requests and the admission capability `portal.access` describe that surface. A deployment may use `PORTAL_PREFIX`; the default is still root, with `/login` and `/dashboard`. The Portal's HTTP route group shares the authorization boundary; its APIs retain resource names under `/api/v1`.

| Vocabulary | Ownership |
| --- | --- |
| Auth | Identification, login, challenge, reset and session lifecycle |
| Account | A user's own account/security/settings experience |
| User | The global identity, user directory, status, imports/exports and identity-owned preferences |
| Team | Teams, memberships and team-scoped grants, independent of where they are used |
| Instance Settings | Values shared by the installation, not settings for an individual user or team |
| Activity / Audit Trail | User activity and tracked changes are separate resources and tables |
| Notifications / Web Push | Storage, queues, delivery and fan-out; Portal is valid for the user-facing inbox |

Apply this vocabulary to files, folders, classes, displayed copy and new schema. Name code for the domain; do not prefix a Users controller with Portal just because its screen is in the workspace. The live tables are `teams`, `team_memberships` (`team_id`), `notification_dispatches`, and `portal_access_requests`. The last deliberately tracks requests to enter the Portal, not team membership requests. Preferences stay in `user_preferences`. Historical migrations keep the names they actually created; do not rewrite applied migrations or add runtime aliases.

Existing API URLs, operation IDs, setting keys, permission codes, persisted event types, realtime channel names, cookie/storage keys and PWA identity remain the one canonical contract where unchanged by the rename. They are not fallback aliases. Renaming one takes a coordinated migration and contract test, not a repository-wide substitution. Team table and notification checkpoint migrations are forward renames. No production or public-client cutover should proceed without a tested backup, matching migration state, and verified access, row counts, and constraints.

Queued Laravel job classes are serialized. To deploy renamed notification jobs, drain the affected notifications queue under the prior release and account for delayed, reserved and retryable failed jobs before replacing workers. Do not deserialize untrusted queue contents during inspection. Once new workers take over, old serialized jobs must not be submitted for retry; no legacy class aliases are available. See the [notification guide](../development/portal-notification-delivery.md).
