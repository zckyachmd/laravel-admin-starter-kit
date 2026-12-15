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


## Reusable validation rules

`AccountEmail::rules()` centralizes the email constraint; recovery asks that
the length cap run before the RFC validator. `BcryptPasswordInput::rules()`
validates existing credentials without applying a modern minimum retroactively.
`NewAccountPassword::inputRules()` adds Laravel’s configured password policy
and optionally requires a matching confirmation. HTTP Form Requests and
Artisan callers share these bundles. Normalization, route-specific fields,
and business validation stay with their use cases.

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
