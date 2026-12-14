# Account profile

Administrators can edit their display name in the Dashboard’s Account panel.
The email field is read-only. A successful save uses the identity returned by
the server to update the form, welcome heading, and sidebar.

Validation and request errors are shown in the workspace language. When the
session has expired, the workspace shows the sign-in form. A CSRF failure
triggers a session check. Each save attempt sends at most one PATCH.

## Password rotation

The Dashboard’s Security section lets administrators change their own password.
The replacement must differ from the current password, meet the [configured minimum](../../../../docs/features/account-policy.md)
(default 16 characters), fit within 72 UTF-8 bytes, and contain no NUL character. A successful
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

## Preferences

Administrators can save their language and theme from the Dashboard’s
Preferences panel. Each save submits both values for the current account.
The signed-in workspace loads the saved values before showing its navigation
and panels. System theme follows the browser’s color scheme. Leaving the
signed-in workspace restores the document’s prior theme.

A valid `?lang=en` or `?lang=id` sets the displayed language until the
administrator saves a language. Saving the theme leaves that override in place.
Saving the language removes only the `lang` parameter.

Mobile QA: on the recent sessions card, confirm that the heading and refresh action wrap without clipping at 320 and 390 px, in English and Indonesian. With multiple sessions, verify that the current-session label remains visible, long device names wrap, and the end-session confirmation stays under the correct device.

Live Mac QA at 320 and 390 CSS px confirmed the Recent Sessions card, its refresh action, and the current-session label using a synthetic database-backed account. At 320 px the page had no horizontal overflow. Sign-out worked and temporary preview resources were removed.
