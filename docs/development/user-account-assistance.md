# User account assistance

## Email verification

For a different enabled, set-up account with no protected platform or administrator role, an operator with `users.resend-verification` can request verification for the current unverified mailbox. The owner's ordinary signed-in verification flow still validates its own proof. It cannot change a pending replacement address, mark email as verified, or accept a destination from the operator.

On an existing installation, reconcile the platform catalog with `php artisan sync:access --isolated`; follow the reviewed `--force` rollout procedure in production. Fresh installations get the same catalog.

## Assisted sign-in factor recovery

The API is disabled by default (`USER_FACTOR_RECOVERY_ENABLED=false`). Leave it disabled until the owner approval screen, private recovery-request notice, and support runbook are deployed and tested. It is not a substitute for the drained maintenance-mode recovery procedure when no retained trusted method or authenticated account-management path is available.

1. The operator needs application permission `users.recover-sign-in`, an enrolled authenticator and a safe session/cache runtime. They request approval for exactly one method on a different enabled, setup-complete, non-privileged account that has own-account access and a usable password registration. Only requests with a retained independent factor are eligible.
2. The authenticated owner lists only their own live requests through Account. To approve **passkey removal**, the owner supplies their current password and a valid current authenticator code. To approve **authenticator removal**, the owner completes a new, user-verified assertion with a retained passkey. This challenge is bound to the exact approval request, independent of normal passkey verification or sign-in. Email is never an approval factor. The operator must never collect the owner's credentials.
3. The same operator confirms with their own current password and authenticator code and records a typed reason. The approval is single-use and expires ten minutes after creation. Changing account credentials, choosing a different method or target, or losing eligibility invalidates it. A stale or unapproved request never removes a credential.
4. The selected factor alone is removed (all passkeys, or the authenticator plus its backup codes). The password, email and retained factor are not replaced. Target-only database sessions and remembered logins are revoked. The action, approval consumption and immutable audit record commit together; Reverb session revocation remains optional and follows the existing post-commit signal.

Keep passwords, codes and credential material out of the audit note. Raw proofs, credential IDs and mailbox addresses are not included in the response or audit. The backend writes private request and completion notices for the owner only. Their payload is empty, and no system push is sent. The request list remains the source of actionable state. Keep this opt-in off until the web client renders both notice types distinctly and links owners to the approval screen.

Each admin action first confirms the target and the specific effect. Email and initial factor approval requests accept an optional audit note (up to 500 characters, plain text). Notes are stored only in the internal audit event; they are not included in email, notifications, approval data, or the current audit feed response. A matching live approval remains unchanged and does not create a second event or resend the notice. The separate factor removal step still requires the holder’s approval, administrator proof, and a documented reason. Do not put passwords, codes, or other secrets in any audit note.

Checking an approval only reads the original operator/target/factor-bound request. If it expired or is no longer valid, starting another one requires the explicit confirmation again. Checking never sends a notification or writes an audit entry.

A delegated operator may open Security even when factor metadata and status revisions are not projected. The directory hint only opens the panel; the selected target’s assistance endpoint decides whether each action is available. Unknown factor status stays unknown in the UI.
