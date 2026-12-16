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

Apply this vocabulary to files, folders, classes, displayed copy and new schema. Name code for the domain; do not prefix a Users controller with Portal just because its screen is in the workspace. The live tables are `teams`, `team_memberships` (`team_id`), `notification_dispatches`, and `user_access_requests`. This table tracks both instance and explicitly team-scoped user access requests. Preferences stay in `user_preferences`. The starter kit uses create-only migrations for a fresh database; it does not include an upgrade path from earlier development schemas. Once a derived application deploys that history, evolve it with new migrations rather than rewriting applied IDs.

Existing API URLs, operation IDs, setting keys, permission codes, persisted event types, realtime channel names, cookie/storage keys and PWA identity remain the one canonical contract where unchanged by the rename. They are not fallback aliases. Renaming one takes a coordinated migration and contract test, not a repository-wide substitution. An existing deployment needs a separately reviewed data migration, a tested backup, and verified access, row counts, and constraints before moving to a different schema history.

Queued Laravel job classes are serialized. To deploy renamed notification jobs, drain the affected notifications queue under the prior release and account for delayed, reserved and retryable failed jobs before replacing workers. Do not deserialize untrusted queue contents during inspection. Once new workers take over, old serialized jobs must not be submitted for retry; no legacy class aliases are available. See the [notification guide](../development/notification-delivery.md).

## File, folder and responsibility checks

Use singular model names matching plural resource tables when Eloquent manages them, such as `UserAccessRequest` and `user_access_requests`. Preserve established vendor names such as Spatie Activitylog’s singular `activity_log`; `AuditLog` explicitly maps to `audit_log`. Tables maintained by Laravel, packages, pivot relations, or narrowly scoped query builders do not need empty model wrappers.

- **Laravel:** use `PascalCase.php` for classes, matching the declared class and namespace. Group HTTP controllers/requests/resources and substantive actions by owning module; keep `FormRequest` validation, versioned response projection, and transactional domain work separate. Jobs use verb + operation; event names describe what happened; listeners use verb + follow-up. HTTP middleware handles request/response boundaries, not deployment rules also used by commands or workers.
- **React:** follow the owning feature, keep component/types PascalCase in source and feature files kebab-case where the directory uses that convention. Prefer the responsible feature and component name; a file inside `components/ui/` does not need a `ui-` prefix. Reserve `portal-*` for the actual authenticated shell or an entry boundary, not a feature component rendered in it. Keep translated product names in locales; names in generated schemas are transport contracts.
- **Database:** plural snake_case resource tables; snake_case columns and explicit foreign keys. A physical rename requires a forward migration tested with existing rows, constraints and a fresh install. A label or PHP rename is not a reason to rewrite historical migration IDs, change a persisted event discriminator, or alias the old table.
- **DRY:** share an implementation when the same rule must stay in sync (for example, session response privacy headers or recovery delivery readiness). Keep two checks separate when their inputs, failure modes or ownership differ (resource membership versus permission; request-origin versus CSRF; activity versus audit). Do not add a forwarding class, generic resource serializer, or one-class-per-event pattern just to shorten a file.
- **Review gate:** check file paths and imports, routes and generated types, raw SQL and migration history, both locales and static selectors, serialized jobs and operational instructions. For deliberate retained names, state which UI surface or transport/storage contract owns each name. Re-run the integration entry points, not just a search for unused strings.
