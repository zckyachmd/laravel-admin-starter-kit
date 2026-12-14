# Recent administrator activity

In **User Directory**, open **Recent admin activity** (**Aktivitas admin
terbaru**). Only enabled administrators can read the overview. It returns at
most 50 events, newest first, from existing user activation/deactivation
history and actual changes to an administrator's own display name.

The overview shows only an internal actor ID, event label and time. It does
not disclose names, email addresses, target IDs, credentials, changed values
or session data. Profile changes record only the actor and time, atomically
with the update; resubmitting the same normalized value records nothing.
The existing per-user status history and public health routes are unchanged.
No audit export or new logger, tracker, or background task is included.

The display limit is not a retention policy: this increment does not delete
historical audit rows. Define retention, deletion/archival and new events
explicitly before expanding coverage.

## Verification

Focused activity, account-profile and per-user status history tests passed on SQLite and Docker MySQL 8.4.13 (21 tests, 165 assertions each). The Mac live browser changed a synthetic admin display name and showed exactly the event label, actor ID and time in the activity panel. The prior name, entered value and email were not displayed in the activity table. Production retention remains a separate policy decision.
