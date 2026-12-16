# Portal Activity filters and actor names

`GET /api/v1/activity` requires `activity.read` and accepts `kind=all|actions|visits`.
Omitting `kind` selects `all`. Action rows include display-name changes, status
changes and directory exports. Visit rows are approximate module navigation
events. The API bounds each applicable event source before merging and returns
at most 50 rows for the selected filter; `has_more` applies to that filter.
Selecting Actions shows older actions even when recent visits dominate All.

The event always identifies the actor by ID. When the reader also has
`users.read`, the response can include the actor's **current** display name
in `actor_name`. Missing or disabled actors and readers without that permission
receive the ID only. The server resolves only actors in the returned page, in
one query, and never returns account credentials, email fields, or the target
of a change. The endpoint remains private and uncached.

This is separate from Audit Trail and does not change audit writes or retention.
