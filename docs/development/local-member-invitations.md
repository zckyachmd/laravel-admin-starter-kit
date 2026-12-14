# First-time Member setup: local preview draft

New CSV imports reserve accounts as disabled Members with `requires_setup` set. Existing users, including previously imported rows, are untouched. A Member awaiting setup cannot be enabled through the normal status action. Completing the invitation sets the first password, enables the account, and lands the user back in the guest flow. It does not change role, provide portal access reserved for administrators, or mark the email verified.

## Preview boundary

The invitation endpoints and portal landing page are not registered unless `MEMBER_INVITATIONS_LOCAL_PREVIEW=true` in `local` or `testing`. The runtime boundary additionally requires `APP_DEBUG=false`, the exact loopback origin from `APP_URL`, and a loopback client. The directory offers `meta.invitation_available: true` only when the current request meets all preview requirements. Both channels are limited to fictional Members at `@example.test`. Use a fresh disposable database; don't point this preview at a shared or real account store. Protected mutation endpoints use the existing session/CSRF policy and explicit XSRF header; the landing page and API responses are not cached and set no-referrer.

- Admin Copy Link: the endpoint returns a 30-minute, single-use URL under the configured portal prefix, without involving mail. The token stays in the URL fragment so it is not sent on page navigation.
- Admin Email: local output reports `delivery: preview_log`, never a URL and never real delivery. Laravel's log transport writes a private test message only to the isolated checkout's `api/storage/logs/member-invitation-preview-mail.log` (mode 0600). A failed delivery reports 503 and revokes the issued token. A separately reviewed delivery implementation can bind the `SendMemberInvitation` interface later without changing token handling.
- Accept: the guest sends the token and new password. The token is verified by digest, exact account/email binding, expiration and pending status. Database changes consume it, set a policy-compliant password, enable the Member and record the outcome in one transaction. A newer invitation replaces the older one. Audit fields include action, account IDs, channel and time only, never the URL, token, email, or password.

Use the local preview only with synthetic credentials and remove the disposable database and mailbox afterward. Hosting configured real delivery, reverse proxy exposure, browser delivery and production enablement are outside this draft.
