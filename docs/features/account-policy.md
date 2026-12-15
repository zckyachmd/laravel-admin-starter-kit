# Account identifier and password policy

Edit the `account` section of `api/config/auth.php` to change the rules for newly accepted account email addresses and new passwords. The identifier stays an email address, not a separate username. The default is an RFC-valid email with at most 254 characters and a new password of at least 16 characters.

The initial admin installer and account password changes use Laravel's global password default. Existing sign-in and current-password verification do not apply the new minimum; tightening it must not prevent existing users from signing in. Separate bcrypt safeguards always reject inputs over 72 UTF-8 bytes or containing a NUL. Do not raise the configured minimum above 72. Keep the required string, RFC email and database-length protections when editing the email rules. CSV keeps its additional single-line format and byte limits.

Refresh Laravel's configuration cache in deployed environments after changing the policy. Verify first-admin setup, CSV preview, password change, existing login, and both UI locales. Extend these same rules for future account creation or password-reset flows instead of copying limits.
