# Account profile

Administrators can edit their display name in the Dashboard’s Account panel.
The email field is read-only. A successful save uses the identity returned by
the server to update the form, welcome heading, and sidebar.

Validation and request errors are shown in the workspace language. When the
session has expired, the workspace shows the sign-in form. A CSRF failure
triggers a session check. Each save attempt sends at most one PATCH.

## Password rotation

The Dashboard’s Security section lets administrators change their own password.
The replacement must differ from the current password, contain at least 16
characters, fit within 72 UTF-8 bytes, and contain no NUL character. A successful
change ends all existing sign-ins and returns this browser to sign-in in the
current language with a confirmation. A CSRF failure checks the session without
replaying the password change.

The workspace allows one profile save, password change, session revocation, or sign-out at a time.

## Recent sessions

The dashboard replaces its session placeholder with a recent browser session
list and per-device inline confirmation. The server lists up to 50 sessions
within its configured lifetime. Refresh updates the list. Failed refreshes keep
the last loaded list visible, and a failed write requires another explicit
confirmation or retry. A CSRF failure checks the current session without
replaying the write. Session selectors live in component memory and go only in
the revoke request body. Revocation uses the shared account action lock.

The prior product has a dedicated security page with a separate current-device
card, a confirmation dialog, pagination, and bulk sign-out. The dashboard panel
uses shared styling and the pinned API supports revoking one other session at
a time. Responsive layout and keyboard behavior still need browser verification.
