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

Sign-in currently uses email; there is no separate username. Keep checks for existing credentials separate from validation that applies only when setting a new password. After changing deployment settings, rebuild config and route caches in the target environment. Test redirects and session behavior on a disposable application before rolling out changes.
