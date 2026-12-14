# Verification and release

- Reproduce installs from both locks, audit the dependency trees, check Composer platform requirements and test build/HTTP health on loopback. Record environment, explicit test commands and verified statuses.
- SQLite validates only the local smoke flow. Run MySQL 8.4 migration and concurrency tests before claiming deployment readiness. Use disposable environments; never run restore or test setup against live databases.
- Production artifact includes matching PHP code, private HTML entry and hashed static assets. Publish only api/public and keep env, storage and private artifacts outside the web root. APP_DEBUG=false, TLS, scoped credentials, backups and health are required. Validate known assets and real 404s before routing traffic.
- If a release is unhealthy, roll back code and assets together if the DB schema is compatible. DB restore is a distinct approval-gated operation. Keep worker jobs and migration compatibility in the rollback plan.
- Report vulnerability advisories with package/version and remediation; audits are scoped evidence, never a security guarantee.

See [baseline evidence](baseline-evidence.md) for current checked results and measured gaps.
