# Portal Activity

Open **Activity** (**Aktivitas**) under Administration. The page shows up to
50 recent events, newest first: Portal module visits, user directory exports,
user activation and deactivation, and changes to an administrator's display
name. Viewing the list requires Portal access and the `activity.read` permission.

Each row shows the action, module, internal account ID, and time. It does not
show names, email addresses, target IDs, credentials, changed values, or session
data. Directory export means the file was prepared, not that it was downloaded.

Visits are a bounded usage signal, not page views, duration, or a record of
which data was read. The same actor and module count at most once in five
minutes under normal shared-cache operation. The browser does not record guests,
offline activity, or opening Activity itself. Technical logs and per-case
Audit Trail stay separate. The 50-row display limit is not a retention policy.

See [Activity and Audit Trail](../development/activity-and-audit.md) for the
permission, data handling, and retention decisions.
