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

### Scope, export, and status reasons

The application directory never changes the active team. When team workspaces
are enabled, its team filter and per-account team labels only show active teams
where the actor is a member with team directory read permission. Read-only
observer access remains on its own audited team-directory route.

Totals are computed before search, status or team filters; the setup count is
separate from enabled/disabled counts. Email verification, passkey enrollment,
and authenticator enrollment are boolean-only and require the existing status
management permission. No credential material is selected or returned.

CSV remains the default. XLSX uses PHP's ZIP extension (included in the Docker
image) and text-only spreadsheet cells. Both formats apply the same filter and
sort as the list, include at most 1,000 matching rows, and export only Name,
Role and Status, without email, team labels or authentication details.

Status changes require a category and a nonblank explanation. Do not enter
credentials or unnecessary personal data. The status audit records the reason
atomically with the change and shows it only in status history for status
managers. Older history entries have no reason.
