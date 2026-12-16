# Team directory data cutover

Use explicit team routes under `/api/v1/teams/{team}/users`. Resolve an active team and current membership from the route, then evaluate the exact action permission in that team. Do not reuse instance user actions with a team switch, accept scope from an upload, or use the active team label as storage identity. Team-disabled installs keep the instance account directory separate from team memberships.

## Team directory export

Require both `users.read` and `users.export` in the selected team. The CSV contains only the names of matching members (including pending or disabled accounts with membership) and caps output at 1,000 rows. It does not export account credentials, email, global flags, or inferred roles. Reject account-level status filters. Successful export preparation logs actor, request ID, and team ID, not search terms or exported names.

## Direct team invitations

There is no team CSV import or batch history. Team membership has an explicit, one-recipient email invitation. Historical instance data is not team-owned and must not be assigned to a guessed default team.

`ManageTeamInvitations` resolves the supplied team, authorizes the issuer there, and stashes a proof without testing whether the email already has an account or belongs to another team. Repeated invitations to the same normalized address and team during the proof's lifetime are silent no-ops. The invitation stores recipient, origin and token digests, not plaintext. New issuance writes a redacted audit event with team and request IDs and no target account or recipient. Audit, invitation and encrypted delivery job write to the same database transaction. Delivery uses the configured invitation transport and a fragment-only proof on the distinct `accept-team-invitation` page; the instance invitation endpoint cannot consume it.

Acceptance requires an authenticated, active, already verified account with matching email. It rechecks canonical origin, current issuer permission, active team, expiry and replay before adding only the team membership. It never changes an account's password or global status and never grants a role. A new account must complete verified onboarding before accepting.

Do not mount an issuance or acceptance HTTP route until the destination exists and has session/MFA enforcement, strict Origin and CSRF checks, request rate limits, and generic submission responses. Before enabling worker delivery, configure proof retention, permanent invitation invalidation for lifecycle changes, and an audience-safe audit projection. Current checks refuse delivery and acceptance while a team or issuer is ineligible.
