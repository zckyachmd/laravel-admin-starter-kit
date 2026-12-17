# Administratively end existing sessions

An instance operator with `users.end-sessions` can end all current stored sessions for a different active, setup-complete, non-privileged account. The action requires the operator's current password and, if already enrolled, a fresh authenticator code; it also checks the displayed operator account, same-origin browser session, and CSRF. If interoperable database sessions or safe operator step-up are unavailable, the operation fails closed.

The optional audit note is trimmed (up to 500 characters); never put passwords, codes or other secrets in it. Successful requests always write `user_sessions_ended`, including when the count is zero. The response and event count the target’s stored sessions cleared, including any expired rows left in storage. Only audit viewers also authorized to end sessions can read the note. Audit records never copy session identifiers or authentication secrets.

The transaction clears target-only database sessions and any legacy remembered sign-in token; the existing private realtime signal tells connected revoked clients to end their local session. No password, authenticator, passkey, role or account status changes. Subsequent normal sign-in is still possible. This is not account suspension or sign-in factor recovery.

On an existing installation, reconcile the access catalog with the reviewed `sync:access` rollout before the action is offered.
