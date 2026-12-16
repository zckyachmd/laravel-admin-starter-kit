# Backup and restore

## Capture and test backups

1. Use the deployment’s approved native backup method for its database engine to capture a consistent copy of the application database. Record the recovery timestamp and verify backup integrity. Apply the deployment’s retention policy, encrypt backups in transit and at rest, and restrict access to the copies and decryption keys.
2. Record the compatible app artifact version and checksum separately. The release unit contains matching PHP code, the private HTML entry and hashed frontend assets. Keep separately versioned configuration and secrets in approved secret storage, including the Laravel `APP_KEY` needed to read existing encrypted values. If media storage is enabled, back it up separately and record the version or recovery point that matches the database.
3. Agree on the recovery point objective (RPO, acceptable data loss) and recovery time objective (RTO, acceptable downtime). Treat them as operational targets. Regularly test decryption and restore in an approved isolated environment, and record the recovered point, elapsed time, validation results and gaps against those targets.

## Recover and cut over

1. Obtain explicit restore approval and sign-off on the source backup and destination. Verify destination identity, database engine/version, isolation, access controls and capacity before importing. Restore into a fresh database. Never restore over a live database or into a target that lacks sign-off or validation.
2. Keep the destination off live traffic, with workers, scheduled jobs and outbound delivery disabled. Verify the selected backup and restore it with the matching native database tooling. Deploy the compatible app artifact, apply the matching configuration and secrets, and recover the matching media if enabled. Confirm schema compatibility before applying any approved migrations.
3. Validate integrity and key application invariants, including administrator access, authorization and media references if enabled. Check liveness, served assets and expected 404s. Before reopening, review restored sessions, remember-me tokens and password reset tokens. Invalidate restored sessions in the configured session store, revoke restored remember-me and pending reset tokens, and verify that old sessions and tokens cannot grant access. Require fresh sign-in and review whether recovered account or permission changes need to be reapplied.
4. Keep workers paused and quarantine restored password-recovery and verification-email jobs, plus pending invitations. Invalidate them in the restored environment before enabling queues or delivery; reissue only when appropriate. Review restored authenticator changes and complete a fresh browser sign-in before reopening. Do not treat a direct authorization check as a substitute for that sign-in.
5. Before routing traffic, stop writes on the original system, including workers and scheduled jobs, and confirm the accepted recovery point and any data loss. Record validation and cutover approval, switch the application to the recovered database, then reopen traffic and resume jobs. Keep the original database intact and isolated under the rollback plan. If cutover fails, pause writes and reconcile any writes made since cutover before switching back.

## Disposable local rehearsal

From an isolated checkout with no live environment files and locked API dependencies, run the PostgreSQL rehearsal using a local Docker engine:

```sh
./scripts/check-postgres-restore.sh
```

The script provisions a disposable PostgreSQL server on loopback and restores into a separate synthetic database. It checks the migration ledger, account access, preferences and audit history, clears restored sessions, remember tokens and password-reset records, then verifies that the synthetic source stayed unchanged. It removes its container and dump. It is not a rehearsal for restoring a database into a different engine.

For a deployment using MySQL 8.4, its independent optional rehearsal is:

```sh
MYSQL_BIN_DIR=/path/to/mysql-8.4/bin ./scripts/check-mysql-restore.sh
```

Neither check covers production cutover, media, or an external backup retention policy. A move from MySQL to PostgreSQL needs a separately approved export/import and parity plan; changing `DB_CONNECTION` does not migrate data.

See [Architecture](../architecture.md), [Verification and release](release.md) and [Baseline evidence](baseline-evidence.md). Use baseline evidence to confirm which checks ran and which release risks remain.
