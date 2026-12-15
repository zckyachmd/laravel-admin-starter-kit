# Backup and restore

## Capture and test backups

1. Use the deployment’s approved native MySQL 8.4 backup method to capture a consistent copy of the application database. Record the recovery timestamp and verify backup integrity. Apply the deployment’s retention policy, encrypt backups in transit and at rest, and restrict access to the copies and decryption keys.
2. Record the compatible app artifact version and checksum separately. The release unit contains matching PHP code, the private HTML entry and hashed frontend assets. Keep separately versioned configuration and secrets in approved secret storage, including the Laravel `APP_KEY` needed to read existing encrypted values. If media storage is enabled, back it up separately and record the version or recovery point that matches the database.
3. Agree on the recovery point objective (RPO, acceptable data loss) and recovery time objective (RTO, acceptable downtime). Treat them as operational targets. Regularly test decryption and restore in an approved isolated environment, and record the recovered point, elapsed time, validation results and gaps against those targets.

## Recover and cut over

1. Obtain explicit restore approval and sign-off on the source backup and destination. Verify destination identity, MySQL version, isolation, access controls and capacity before importing. Restore into a fresh database. Never restore over a live database or into a target that lacks sign-off or validation.
2. Keep the destination off live traffic, with workers, scheduled jobs and outbound delivery disabled. Verify the selected backup and restore it with the matching native MySQL tooling. Deploy the compatible app artifact, apply the matching configuration and secrets, and recover the matching media if enabled. Confirm schema compatibility before applying any approved migrations.
3. Validate integrity and key application invariants, including administrator access, authorization and media references if enabled. Check liveness, served assets and expected 404s. Before reopening, review restored sessions, remember-me tokens and password reset tokens. Invalidate restored sessions in the configured session store, revoke restored remember-me and pending reset tokens, and verify that old sessions and tokens cannot grant access. Require fresh sign-in and review whether recovered account or permission changes need to be reapplied.
4. Keep workers paused and quarantine restored password-recovery jobs and pending invitations. Invalidate them in the restored environment before enabling queues or delivery; reissue only when appropriate. Review restored authenticator changes and complete a fresh browser sign-in before reopening. Do not treat a direct authorization check as a substitute for that sign-in.
5. Before routing traffic, stop writes on the original system, including workers and scheduled jobs, and confirm the accepted recovery point and any data loss. Record validation and cutover approval, switch the application to the recovered database, then reopen traffic and resume jobs. Keep the original database intact and isolated under the rollback plan. If cutover fails, pause writes and reconcile any writes made since cutover before switching back.

## Disposable local rehearsal

`scripts/check-mysql-restore.sh` is the entry point intended for a local rehearsal with synthetic fixtures and fresh, disposable MySQL source and destination databases. Run it only in an isolated local worktree with no live connection settings, credentials or backup data. From that worktree, use an unprivileged shell with the pinned PHP and Composer dependencies already installed:

```sh
MYSQL_BIN_DIR=/path/to/mysql-8.4/bin ./scripts/check-mysql-restore.sh
```

The rehearsal creates its own socket-only MySQL server, dumps the synthetic source database, and restores into a different schema with a scoped import user. It checks migrations, preferences and status history. In the restored schema only, it clears the synthetic archived sessions, remember tokens and password-reset records, then confirms fresh admin authentication. The rehearsal removes the disposable dump and server. It covers the local database backup and restore path, not media, app-artifact rollback or production cutover. A real recovery requires the approved native backup, restore, validation and cutover steps above.

Native references: [MySQL 8.4 logical backup](https://dev.mysql.com/doc/refman/8.4/en/mysqldump.html) and [reloading SQL backups](https://dev.mysql.com/doc/refman/8.4/en/reloading-sql-format-dumps.html).

See [Architecture](../architecture.md), [Verification and release](release.md) and [Baseline evidence](baseline-evidence.md). Use baseline evidence to confirm which checks ran and which release risks remain.
