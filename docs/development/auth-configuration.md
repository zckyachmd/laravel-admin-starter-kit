# Authentication and access configuration

Keep deployment configuration, input validation, and catalog data separate. Find the owner in this table before adding a key or creating a file.

| What changes | Where to edit |
| --- | --- |
| Application sign-in features: TOTP, passkeys, invitations, and recovery | `api/config/auth.php`, in the relevant feature group |
| Whether a deployment permits managing or assigning Portal roles | `auth.access` in `api/config/auth.php`; the Portal database setting may pause an allowed feature, never enable a blocked one |
| Laravel auth guards, user providers, password broker, and confirmation timeout | The standard Laravel sections of `api/config/auth.php` |
| Vendor settings used directly by Laravel Fortify or Spatie Permission | `api/config/fortify.php` or `api/config/permission.php`; do not move vendor keys into application config |
| The prefix for Portal page URLs, not API endpoints | `api/config/portal.php` |
| Email and new-password validation | Reusable classes under `api/app/Rules/`; compose Laravel rules instead of duplicating validation logic |
| Default role grants and Portal setting values | The colocated data-only files in the [catalog conventions](../../api/README.md#catalog-conventions) |

Sign in with an email address or an optional username. Keep checks for existing credentials separate from validation that applies only when setting a new password. After changing deployment settings, rebuild config and route caches in the target environment. Test redirects and session behavior on a disposable application before rolling out changes.


## Supported profile for privileged flows

Use database sessions and the shared database cache on the application database
connection for the initial supported full Portal profile. Use one HTTPS origin,
secure session cookies, a stable app key, and debugging disabled. Some
enrollment paths can accept Redis for session locks, but that is not proof that
password/TOTP confirmation, operator recovery or privileged writes work with
Redis as the default cache. Do not treat Redis as covered by this baseline until
both paths are verified together.

Before release, verify sign-in and credential changes with independent sessions
and competing requests on disposable MySQL. Rehearse restoring a compatible
artifact and database with old sessions, invitations and queued recovery state
quarantined before reopening. Sequential tests and a route inventory do not
close either release gate.


## Account email verification

Request and resend leave the current login and any existing verification link
unchanged while mail is being sent. The new single-use proof replaces the old
one only after the mail transport accepts delivery and the database confirms
the same account identity and pending proof are still current. A failed resend
does not extend the old link's lifetime or invalidate a still-valid link.

If another request changes the pending proof or confirms it first, the
unfinished request returns 409. Refresh the account email status before
retrying. A message can have been accepted for delivery before a concurrent
change or database failure blocks activation; its link will not work. This
can also happen when there was no previous link to fall back to. The API
returns 503 for a mail or database failure and does not log addresses, proof
tokens, or raw mail transport exceptions.

## Reusable validation rules

`AccountEmail::rules()` centralizes the email constraint; recovery asks that
the length cap run before the RFC validator. `BcryptPasswordInput::rules()`
validates existing credentials without applying a modern minimum retroactively.
`NewAccountPassword::inputRules()` adds Laravel’s configured password policy
and optionally requires a matching confirmation. HTTP Form Requests and
Artisan callers share these bundles. Normalization, route-specific fields,
and business validation stay with their use cases.

## Authenticator attempt budget

TOTP and backup-code verification share the existing five-per-minute budget
for the account identified by the password-confirmed session. Choosing the other
method does not reset the budget. The existing route limits still apply before
factor verification; the account budget does not rely on a client-supplied ID
or IP address. Keep the rate-limit cache shared by all API processes.

## Remember me

The optional checkbox is unchecked by default. It persists the same revocable
database session cookie across browser restarts, within the normal
`SESSION_LIFETIME` idle timeout. Unchecked logins use a browser-session cookie.
`SESSION_EXPIRE_ON_CLOSE=true` overrides the choice, and the Portal offers it
only with database sessions. No Fortify recaller is issued. A pending TOTP
challenge remains non-persistent; the opt-in takes effect only after a valid TOTP
or backup-code confirmation. Sign-out, session revocation, account disablement,
password changes and expiry keep their existing behavior. Browser settings can
still clear cookies or restore a browser session independently of the Portal.

## Account email verification and changes

Request and resend return HTTP 204 after a same-database transaction records a
pending proof and enqueues encrypted delivery on `account-email`. That status
does not confirm provider acceptance. Use a supervised database queue on the
application's connection; a synchronous or separate queue cannot accept these
requests. Deploy migrations before accepting requests and keep both API and
workers on the same release and application key.

The worker rechecks the pending proof, account eligibility, matching origin,
and configured mailer before sending. It releases the database lock before
SMTP. Successful resend replaces the previous link for that address; an
unsuccessful resend leaves the previous link valid until its original expiry.
Changing the destination supersedes earlier requests. Provider acceptance
cannot be atomic with a subsequent account change: a message already in flight
may arrive, but its superseded or consumed proof cannot be confirmed.

Delivery makes one attempt; use **Resend** after correcting the underlying
configuration. Pending candidate hashes expire after 30 minutes; run
`php artisan schedule:run` each minute on one application instance for hourly
pruning of expired reservations. Delivery outcomes use `account.email.delivery`
with the initiating request ID and an outcome only. No mailbox, proof, message,
or provider exception is logged. Password recovery and team invitations use
the same fields in `account.recovery.delivery` and `team.invitation.delivery`.
Recovery logs `processed` whether or not the worker found an eligible account,
so the outcome does not disclose account existence.

## Transactional email branding

Email verification, password reset, and team invitations share the Laravel
mail views in `api/resources/views/mail/`. Set `APP_NAME` for the brand name,
and replace `api/resources/mail/brand.png` with the app's square PNG (up to
512 × 512 pixels and 32 KiB), or remove it to show just the brand name. The
pictured starter icon matches the existing app install icon. It is embedded
in the email, never fetched from a URL.

## Portal access requests

An enabled account that completes its normal sign-in (including any required
authenticator proof) but lacks Portal access can submit a reason, at most 500
characters, from the access-denied screen. Guests and pending authenticator
challenges cannot request access. Only the account's latest request is visible
to it. A database uniqueness constraint reserves one pending slot per account,
and resolving that request releases the slot for a later request.

Administrators need both Portal access and `users.change-member-status` to
list and resolve requests. Resolution only closes the request. It does not
grant a role, set an account flag, or send a notification. Both writes require
CSRF, are rate limited, and record the actor and event in an audit without
duplicating the reason. Deleting the requester removes the owned requests and
their audits; deleting the resolver does not remove someone else's records.

TOTP verification checks the verified password challenge, factor, expiry, and
account eligibility independently of Portal roles. The Portal session response
and its data endpoints still enforce their original permissions after sign-in.
If the access catalog is not ready, the request endpoints do not treat that as
a confirmed access denial that can be acted on.

Browser JSON and privileged binary API calls reject unexpected HTTP redirects.
An authentication or registration throttle leaves the submit action paused only
when the server supplies a valid `Retry-After` deadline. Expiring that pause
does not submit anything; the user must act again. A temporarily unavailable
registration proof check is not reported as an invalid proof, and neither check
is automatically replayed.

Session reads that receive a valid rate-limit deadline retry after that deadline,
within the same bounded automatic retry budget used for transient failures.

Successful sign-out prompts open Portal tabs on the same browser profile and
origin to verify their session immediately, even when realtime is disabled.
The browser sends a storage-change hint containing no account or session data;
Laravel still decides whether the current cookie is signed in. This does not
sync across different browser profiles or devices, and blocked browser storage
falls back to the usual session checks.

Logout and device subscription writes require the ID of the account that
initiated the action in `X-Expected-Account`. A mismatch returns 409 without
applying or replaying the action. A signed-in account denied workspace entry
receives only its own ID from the session endpoint for this sign-out flow.
