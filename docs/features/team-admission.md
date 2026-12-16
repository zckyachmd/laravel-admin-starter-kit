# Team admission

A registered account, membership, and a role are separate things. A membership never assigns permissions automatically. Spatie stores role grants in team scope; two teams can use the same role name with different permissions.

| Action | Initiated by | Where it is recorded | Result |
|---|---|---|---|
| Invite | Authorized team or instance administrator | `team_invitations` | The holder of an existing signed-in account with the matching email can accept or decline using the emailed link. Acceptance creates membership, not a role. |
| Add directly | Authorized administrator of that team, if enabled in Instance Settings | `team_memberships` and `audit_log` | Membership becomes active without recipient confirmation. No invitation or role is created. |
| Request access | Signed-in user with no applicable role or active membership | `user_access_requests` | A request targets the instance or one selected team per row. Multiple teams can be selected, with independent status. Review currently records a decision to mark as reviewed; it does not create membership or a role. |

Install-time Teams mode must allow team storage. Multi-team workspace, requests, and membership admission are explicit deployment opt-ins (`TEAM_WORKSPACE_ENABLED`, `TEAM_ACCESS_REQUESTS_ENABLED`, and `TEAM_MEMBER_ADMISSION_ENABLED`). Direct add also requires the persisted `team_direct_add` switch, which defaults to off. The API checks it during the transaction, independently of what the interface shows. Invite delivery requires trusted mail configuration. Use the shared `MAIL_MAILER=smtp` with the canonical HTTPS app URL, or select a supported configured provider on a derived installation. The standard Compose worker consumes `team-invitations`; other deployments must supervise a worker for that queue on the configured transactional database connection. Development Compose uses the non-delivering default mailer and clears external SMTP configuration. Use synthetic accounts and a non-delivering transport for development QA.

Team invitations target existing active accounts. Initial-account activation by invitation is retired. The invitation link and authenticated account together prove mailbox access for this invitation; they do not change the account password, email verification, or existing factors. No email is delivered for an address without a matching active account.
