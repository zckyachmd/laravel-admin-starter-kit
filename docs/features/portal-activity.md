# Portal Activity

Open **Activity** (**Aktivitas**) under Administration. The page shows up to
50 recent events per filter, newest first: Portal module visits, user directory exports,
user activation and deactivation, and changes to an administrator's display
name. Viewing the list requires Portal access and the `activity.read` permission.

Choose **All**, **Actions**, or **Visits**. Filtering takes place before the
result limit, so older actions remain visible even when visits fill All.

Each row shows the action, module, actor, and time. Readers who also have
`users.read` see the current display name of an enabled actor. Otherwise,
the row shows the internal account ID. Email addresses, target IDs,
credentials, changed values, and session data are not returned. Directory
export means the file was prepared, not that it was downloaded.

Visits are a bounded usage signal, not page views, duration, or a record of
which data was read. The same actor and module count at most once in five
minutes under normal shared-cache operation. The browser does not record guests,
offline activity, or opening Activity itself. Technical logs and per-case
Audit Trail stay separate. The 50-row display limit is not a retention policy.

See [Activity and Audit Trail](../development/activity-and-audit.md) for the
permission, data handling, and retention decisions.
