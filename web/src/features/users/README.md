# User directory

Non-admin rows offer Activate or Deactivate. Both require inline confirmation.
Deactivation ends the user's active sessions. Activation allows future sign-ins
without restoring those sessions. The server enforces the administrator
restriction and requires database-backed sessions on the application connection.

A successful update reloads the current search, status filter, and page. If the
outcome is uncertain, the operator can explicitly retry or reload the list to
check the current status. Reloading only reads the directory.

**Status history** (**Riwayat status**) opens a read-only section for the
selected directory row, including when the account has no recorded changes.
Entries appear newest first with the time in the browser's time zone, the
actor's name when available, and the status before and after. History pages
leave the directory filters and pagination in place.

Live Mac QA at 320 and 390 px confirmed the directory keeps long synthetic names, email addresses and both row actions readable. The table retains its local scroll region; the 320 px page itself had no horizontal overflow. TypeScript, build and all 123 web tests passed, with no change to filters or actions.
