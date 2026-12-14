# User directory

Non-admin rows offer Activate or Deactivate. Both require inline confirmation.
Deactivation ends the user's active sessions. Activation allows future sign-ins
without restoring those sessions. The server enforces the administrator
restriction and requires database-backed sessions on the application connection.

A successful update reloads the current search, status filter, and page. If the
outcome is uncertain, the operator can explicitly retry or reload the list to
check the current status. Reloading only reads the directory.
