# User CSV import preview (draft)

This draft validates a file for preview only. In User Directory, choose
**Preview user CSV** (ID: **Pratinjau CSV pengguna**), pick a file, and choose
**Validate file**. The screen shows which lines need correction, but has no
apply or save action. Closing the panel clears its preview and cancels an
in-flight request.

`POST /api/v1/admin/users/import/preview` requires the existing enabled-admin
gate, same-origin browser middleware and the CSRF token header. It accepts one
multipart `file` field, returns private/no-store JSON, and reports file-level
errors under `errors.file`. The application doesn't move or retain the PHP
temporary upload, write user/audit records, or log rows. Normal browser session
handling is unchanged.

The draft template
is UTF-8 (optional BOM), comma-delimited, with an exact `name,email` header. Use
LF or CRLF and doubled quotes inside quoted fields. Each row occupies one
physical line. Files are limited to 256 KiB and 1,000 data lines; blank lines
count toward the limit but do not produce preview rows.

Names are required, at most 255 characters, and contain no control characters.
Emails are required, ASCII email addresses, at most 254 bytes, and compared
case-insensitively within the file. All rows sharing a normalized email are
flagged, so there is no implicit first-row-wins rule. A wrong header, invalid
encoding or file-level limit yields no rows. For other files, each preview row
returns its physical line number and either normalized fields or error codes.
Nothing is persisted, sent or logged by the parser.

The current admin export is a report with Name, Role and Status and deliberately
does not contain an account identifier. It cannot be reimported as an update
template. The email field is a candidate address, not a decision to match,
create, update, invite, change login addresses, or assign roles. Decide the
authorized operation and stable identity before adding a write flow; revalidate
rows at apply time, with separately reviewed permissions and audit/history.

## Acceptance for the preview increment

On the login/navigation baseline `ac926eb`, all 113 PHP tests and 119 web tests passed, as did TypeScript, OpenAPI drift and the production build. The live Mac browser used an isolated SQLite account and uploaded a synthetic CSV: the screen showed one valid row and one invalid email at the correct line, no Apply action, and an unchanged directory. Closing cleared the preview. Browser sign-out passed. This ships validation only, not account import.

MySQL 8.4.13 Docker also passed the seven focused parser and preview tests (35 assertions). Temporary browser fixtures, preview and database were removed.
