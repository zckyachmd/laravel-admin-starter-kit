# User status confirmation

Apply migration `2026_12_16_000129_add_status_revision_to_users` before serving the new API. It initializes the revision to zero on existing accounts without changing their status or history. Future transitions must use `ChangeUserStatus` so the status, revision, session invalidation, and audit record commit together.

An authorized client sends the listing's `status_revision` with the status change, and sends `X-Expected-Account` from the authenticated session. Access-request resolution and workspace selection also require that header; it is a compatibility check, not an authentication or authorization credential. Release the updated web and API together. Clients must refresh and ask for a new confirmation after a conflict; never automatically replay an old status decision. A no-op at the current revision does not increment the revision or add an audit record.
