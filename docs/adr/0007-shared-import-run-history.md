# Shared import run history

Status: accepted design reference. It does not re-enable user CSV import or add a generic import subsystem to the starter kit.

## Decision

Use one `import_runs` ledger when applications need imports across multiple modules. A run identifies who performed it, the stable module key, the authorized team if applicable, timestamps, terminal status, and counts of accepted, rejected, and skipped rows. Keep this separate from `activity_log` (what the user did) and `audit_log` (which business fields changed). Link by run ID where useful; do not duplicate payloads.

- Scope every read and report download to the module's policy and the run's team. An instance-owned module uses no team ID. Do not expose all import history through a single authorization check.
- Modules own parsing, validation, and writes. A preview never changes business data; reviewable jobs make submitted runs idempotent. Use explicit statuses instead of reconstructing them from counts.
- Do not persist raw rows, sensitive field values, untrusted filenames, or file contents in the ledger. Any necessary failure report is sanitized, authorized, and expires separately. Preserve stable error codes and row numbers for review.
- Existing `user_import_runs` entries are historical; user CSV import stays disabled. When adopting the ledger for actual modules, migrate only minimal authorized historical metadata if needed. Do not keep two writers or invent empty abstractions before the first module needs them.

## Review gate

Test two modules and two teams, including cross-team denial, duplicate job delivery, safe rejection reports, and preservation of the exact status and counts after completion. Confirm the retention policy before storing any report artifact.
