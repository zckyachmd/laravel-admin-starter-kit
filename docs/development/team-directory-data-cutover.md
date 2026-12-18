# Team directory data cutover

Use explicit team routes under `/api/v1/teams/{team}/users`. Resolve an active team and current membership from the route, then evaluate the exact action permission in that team. Do not reuse instance user actions with a team switch, accept scope from an upload, or use the active team label as storage identity. Team-disabled installs keep the instance account directory separate from team memberships.

## Team directory export

Require both `users.read` and `users.export` in the selected team. The CSV contains only the names of matching members (including pending or disabled accounts with membership) and caps output at 1,000 rows. It does not export account credentials, email, global flags, or inferred roles. Reject account-level status filters. Successful export preparation logs actor, request ID, and team ID, not search terms or exported names.

## Direct team invitations

There is no team CSV import or batch history. Team membership has an explicit, one-recipient email invitation. Historical instance data is not team-owned and must not be assigned to a guessed default team.

`ManageTeamInvitations` resolves the supplied team, authorizes the issuer there, and stashes a proof without testing whether the email already has an account or belongs to another team. Repeated invitations to the same normalized address and team during the proof's lifetime are silent no-ops. The invitation stores recipient, origin and token digests, not plaintext. New issuance writes a redacted audit event with team and request IDs and no target account or recipient. Audit, invitation and encrypted delivery job write to the same database transaction. Delivery uses the configured invitation transport and a fragment-only proof on the distinct `accept-team-invitation` page; the instance invitation endpoint cannot consume it.

Acceptance requires an authenticated, active, already verified account with matching email. It rechecks canonical origin, current issuer permission, active team, expiry and replay before adding only the team membership. It never changes an account's password or global status and never grants a role. A new account must complete verified onboarding before accepting.

Before enabling worker delivery, configure proof retention and permanent invitation invalidation for lifecycle changes. Current checks refuse delivery and acceptance while a team or issuer is ineligible. Do not expose raw invitation audit payloads to team consumers.

### Gated admission HTTP API

The API routes are disabled by default. An operator must explicitly enable both
`TEAM_WORKSPACE_ENABLED` and `TEAM_MEMBER_ADMISSION_ENABLED` after the dedicated
recipient page is deployed and queue/mail settings are verified. Do not enable
them in an environment that cannot render the acceptance/decline page.
Existing invitation availability and canonical HTTPS rules still apply.

- `POST /api/v1/teams/{team}/users/invitations` requires scoped `users.invite-member`.
- `POST /api/v1/team-administration/{team}/invitations` separately requires instance
  admin admission and instance `users.invite-member`; it does not change the
  actor's memberships or access to normal team routes.
- Both issuance endpoints require the current password and a fresh authenticator
  code when enrolled, and return 202 with no body for valid requests regardless
  of recipient existence. The queued worker privately filters to eligible verified
  existing accounts; it does not send team invitations to unknown addresses.
- `POST /api/v1/auth/team-invitations/context` returns only the team name and
  expiration to the signed-in matching verified recipient. Post the fragment
  proof as `{ "token": "…" }` to context, `/accept` or `/decline`. Decisions return
  204, consume the proof and award no role. A decline leaves membership unchanged.
- `POST /api/v1/teams/{team}/users/admissions` adds an active verified account
  by exact email without exposing an account directory. It requires scoped system Admin, the invite permission and current
  password plus fresh enrolled TOTP. It requires the instance setting
  `team_direct_add` (default on for fresh installs), checked under lock on every call. Existing
  membership is a no-op; detached role or permission rows block addition rather
  than activating stray grants. Existing global identity data is not returned.

Mutations use session authentication, `X-XSRF-TOKEN`, bounded rate limits and exact
same-origin requests. The recipient route does not require existing team
membership. No public onboarding or account-search endpoint is introduced.

`GET /api/v1/teams/{team}/users/admission` reports `can_invite`,
`can_add_directly` and `requires_totp` for the current actor. It does not inspect
possible invitees, and the mutation independently checks these permissions.

### Pause only Team Invitations

An instance administrator can pause **Team Invitations** in **Instance Settings**.
The switch defaults on where Team admission is deployed. Turning it off stops
both issuer routes, recipient context and decisions, and queued delivery that
has not started sending. This does not pause account-setup invitations or change
the independent direct-add setting. An SMTP message already handed to the
provider cannot be recalled.

Pausing retains proof state and expiry. An unexpired, otherwise valid link can
resume when the switch is turned on; jobs consumed while paused are no-ops and
are not requeued automatically. Re-enabling does not extend any expiry. On an
installed instance, `sync:settings` provisions a missing default without changing
saved values. The deployment ceiling and existing scoped permission checks
still apply, even when the switch is on.
