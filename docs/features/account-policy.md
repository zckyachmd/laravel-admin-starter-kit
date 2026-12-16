# Account identifier and password policy

The sign-in identifier is an email address. Fortify's `username` setting names the existing email field; it does not add a separate username.

- `api/app/Rules/AccountEmail.php` composes Laravel’s standard email rules in a custom validation rule: a required RFC-valid string, up to 254 characters. Recovery keeps its existing validation order and shares the same email limits.
- `api/app/Rules/NewAccountPassword.php` extends Laravel's password rule for new credentials: at least 8 characters. First-admin/account creation, password changes and recovery use it.
- `api/app/Rules/BcryptPasswordInput.php` rejects passwords over 72 UTF-8 bytes or containing a NUL. The new password minimum does not apply to existing sign-in or current-password proof.

When changing the rules, verify first-admin setup, existing sign-in, password change, recovery and invitation acceptance. Keep the configured minimum within bcrypt's byte limit and avoid weakening the email length and format checks.

## Account display timezone

Account preferences store an optional IANA timezone for display, independent of language.
An unset value or explicit `null` means follow the device; omitting `timezone` from a preference
update preserves it. The preference read and authorized session bootstrap return this value.
It does not change the server timezone, UTC database timestamps, audit records, or exports.
