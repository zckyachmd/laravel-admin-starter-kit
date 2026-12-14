# Admin account recovery

**Design only. Recovery is not implemented.** See [Laravel password reset documentation](https://laravel.com/php/docs/13.x/passwords) for the native broker contract.

Keep recovery off by default. When approved and enabled, register only the recovery endpoints in the auth group in `api/routes/api.php`, keeping Fortify’s automatic routes suppressed. Use Fortify’s reset feature and Laravel’s existing database password broker, `User` model, and enabled-users provider. Apply the existing `access-admin` eligibility rule at issuance and redemption. Email identifies the existing account and supplies the destination already on file. Recovery never changes email, verifies it, or registers an account.

## Guest JSON contract

Both POSTs use the existing same-origin browser API, CSRF cookie bootstrap and token header, JSON responses, and `Cache-Control: private, no-store`. Reject active sessions with JSON `409`. With recovery off, both routes return the ordinary JSON `404`.

| Endpoint | JSON body | Result |
| --- | --- | --- |
| `POST /api/v1/auth/forgot-password` | `email` | `202` with the same generic message for eligible, unknown, disabled, ineligible, and broker-throttled accounts. |
| `POST /api/v1/auth/reset-password` | `email`, `token`, `password`, `password_confirmation` | `204` on success, then sign in normally. One generic `422` for unknown, disabled, ineligible, expired, invalid, or used links. |

Use the signed-in password rules and localized EN/ID validation. Rate-limit both endpoints by IP and normalized email independently of account existence. Use the configured canonical application origin for a stable `/reset-password` link, with email and token in the fragment to keep them out of HTTP URLs. Strip the fragment after reading it, use a no-store page with no referrer, and exclude recovery payloads and links from logs, traces, and analytics.

## Revocation and races

Signed-in password change locks the user, clears the remember token, and invalidates the current session. The existing session authentication middleware rejects other sessions with an old password fingerprint. Reset must revoke **every** prior session and remain a guest.

The broker checks the token before invoking its callback and deletes it afterward. Wrap the entire broker reset in a transaction on the shared user, token, and session database. Lock the user row before broker validation and recheck eligibility under that lock. Save a freshly hashed password, clear the remember token, delete all user session rows, and commit token consumption together. Serialize issuance, signed-in password change, and account status changes on the same user lock. Invalidate outstanding reset tokens on password and status changes, and dispatch notifications and reset events only after commit.

Require protected requests to match a password fingerprint bound to the credential verified at sign-in. The pinned Laravel guard already stores a password-derived fingerprint on normal login, so start there rather than duplicating authentication. Its generic session middleware can initialize a missing fingerprint later; it does not by itself provide the draft's fail-closed guarantee. Review legacy or remembered session handling and the automatic password-rehash path before enabling recovery. Verify that missing or stale fingerprints cannot authorize later requests, even if a late session save survives row deletion. Requests already authorized before reset may finish.

## Verification and rollout

Use only fake notifications and disposable reserved-domain fixtures locally. Future tests should prove response equivalence, CSRF, expiry, replay, rollback, and MySQL races between issuance, reset, login, password change, and deactivation. Run future same-origin browser tests from the fake link through reset and sign-in, including a second signed-in browser that loses access. Decide the mail sender, provider, and enabled environments before rollout. Real delivery requires explicit approval.
