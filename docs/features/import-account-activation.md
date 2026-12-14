# Activate an imported account

Status: both delivery channels approved. Implementation and rollout QA remain separate; this design does not enable the feature.

## Current workflow

CSV import creates inactive Member records, skips registered email addresses and does not send messages. An imported account has an undisclosed random credential. Changing its directory status alone does not let the owner sign in. An active Member still has no administrator access.

## Proposed workflow

1. Keep import create-only. A new imported record starts with **Setup required**, distinct from a previously active account that was later deactivated. Do not infer pending setup for every old inactive Member.
2. An enabled administrator opens the record, confirms the recipient and explicitly issues setup. No bulk sending by default. Reject setup for admins, existing active accounts or accounts whose address has changed since issuance. The directory's existing activate action must not bypass pending setup.
3. The owner chooses a password under the application's shared credential policy. Issue a short-lived, single-use invitation bound to that account and address; store only its digest. The setup form lives under the portal prefix and does not sign the recipient in automatically.
4. In one transaction, successful setup consumes the invitation, stores the password, changes the pending Member to active, and writes a redacted audit event. Preserve the Member role and existing portal access checks. Reissue or cancellation invalidates the old invitation. No password or invitation value in exports, history, or application logs.
5. Keep delivery in a local test transport during QA. Production issuance and message delivery require separate deployment review.

The two explicit choices share one credential lifecycle. Email sends to the account address via a configured transport; failures must be reported and must not reveal an invitation link. Copy link never sends email and remains available without SMTP. Admins sharing a link must verify the recipient through a trusted channel. Use the application log only for synthetic QA, never as a production delivery fallback.

## Acceptance

- Valid import leaves new accounts pending and registered addresses unchanged. Ordinary disabled accounts retain their prior status workflow.
- Initiating setup does not set a password, enable an account, or dispatch real email during QA.
- A fresh invitation lets only its recipient enroll once, and applies the configured minimum and bcrypt bound. Cancelled, expired and replaced invitations leave credentials and access unchanged.
- Completion allows ordinary Member sign-in without administrator privileges; setup does not create a session.
- Audit records only the actor, target reference, time, and lifecycle event. A failed write leaves the remaining invitation and account state consistent.
- Browser, SQLite and disposable MySQL tests use synthetic accounts only.
