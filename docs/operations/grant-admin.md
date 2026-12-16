# Manage account provisioning from the deployment console

The reserved Admin role cannot be granted or revoked through the website. The deployment operator alone can run `php artisan user:manage assign-role` from the trusted deployment console, and must authenticate an existing enabled Admin account in the command. Do not enable a web endpoint or copy someone else's credentials.

## Create accounts

- Install a fresh application with `php artisan app:install`. It invokes `user:manage create --first-admin` interactively after migrations and default settings. The initial Admin username is optional. The first Admin and durable one-time claim are written together. An existing claim makes this command a no-op, even if the original account is gone; do not remove the claim to replace a lost administrator.
- For an installed application, use `php artisan user:manage create` from a trusted, drained deployment console. It creates a **Member** only, never a Portal Admin. It asks for the new account name, email, optional username, and matching password, then requires explicit confirmation and proof from an existing enabled, setup-complete Admin (current password, and a fresh authenticator code if enrolled). Production requires `--force` for creation. Successful provisioning records actor/user IDs and time, never passwords or MFA secrets.
- No command silently resets credentials, overrides MFA, elevates a Member through creation, or deletes an account. If all Admin access is lost, use a separately approved recovery procedure or restore a verified backup; reinstalling is not an account recovery method.

## Grant the reserved role

## Before running

- Use the release that includes both member setup and the role-audit migrations. Check the environment and database before changing any account. Do not run against a production database as a test.
- Take the portal into maintenance mode on all serving nodes and stop new browser traffic, including maintenance bypass traffic. Wait for in-flight requests to finish before granting. This is an operator precondition: maintenance mode alone cannot prove request drainage.
- Use database-backed sessions on the same connection as users. The interactive command will refuse a different session store. No background operation, unattended alias, or force option is supported.
- Identify the existing enabled Admin and the separate, enabled account that completed setup. The target must have verified its current email because the console selects it by address. A self-asserted address from optional signup is not proof. Accounts still requiring setup or already Admin are not eligible.
- Registration and access requests do not require email verification. If your deployment does not support verification, first installation is unaffected; later email-based promotion stops safely. Use a separately reviewed identity-checked provisioning procedure rather than setting verification timestamps or bypassing this check.
- If the acting Admin has TOTP enrolled, use their authenticator and a shared database cache on the application connection. Incomplete enrollment and unsupported cache configurations are refused. The command has no recovery-code or password-only fallback for an enrolled Admin. Do not disable MFA to make a grant.

## Interactive workflow

Run `php artisan user:manage assign-role`, enter the two account emails, review the target, and explicitly confirm the request-drain statement and role change. Enter the acting Admin's current password at the hidden prompt. After the password is verified, an enrolled Admin is prompted for a fresh six-digit authenticator code, also hidden. Fortify verifies the code against the current factor before the grant. Do not pass passwords or codes as arguments, environment variables, email, or shared notes.

On success the target becomes Admin, their saved sessions and remember token are revoked, and one audit records actor ID, target ID, prior/new Admin status, and UTC time. The target must sign in again. The role change, saved session deletion and audit are on the same database transaction. The command does not send notifications, disclose credentials, create unreconciled role permissions, or change another user's password. No web permission path changes.

If the command reports an uncertain result, verify the account and audit from the deployment console before retrying. Restoring traffic is a separate deployment step. There is no role revocation or demotion in this increment; do not manually edit a role or roll back the audit migration to undo a grant.

The native TOTP operator grant implementation was verified with 28 focused
tests (564 assertions) on a disposable MySQL 8.4.13 database. The same
implementation combined with the reset preview passed 21 focused SQLite
tests (514 assertions). No real administrator was granted access.

## Reset a lost authenticator

Run `php artisan user:manage reset-2fa` only in maintenance mode after draining
web and worker processes. An independent, enabled full Admin who has completed
setup must confirm the target and prove their own password and fresh enrolled
authenticator code. A sole Admin cannot reset their own factor via this command.
There is no HTTP endpoint or recovery-code override.

The reset revokes the target's authenticator, backup codes, passkeys, persistent
sign-in token, database sessions, and outstanding password-reset token. The target
must sign in using their existing password and enroll a new authenticator;
ensure deployment policy permits enrollment before resuming access. The audit
records actor, target and time, not credentials. This operation grants no role.
