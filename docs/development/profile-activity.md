# Profile activity cutover

Profile changes now use `activity_log`, in the same transaction as the profile
write. A display-name change records `display_name_changed`; a username-only
change records `account_profile_updated`. Both changed together still emit one
display-name event. No-op requests do not create activity. Only the actor, time,
event, and server-issued correlation ID are stored, never names, usernames or a
before/after snapshot. The existing Activity endpoint may resolve the current
display name for authorized readers; it does not expose the correlation ID.

Deploy the new writer and migration together with profile writes paused and
drained. Migration 000043 removes only `account_profile_audits`. Retiring its
old rows without backfill is intentional. Rollback restores the empty legacy
schema for old code, not its former data. New activity remains in `activity_log`
and would not be visible under the old reader.
