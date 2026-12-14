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

The workspace allows one profile save, password change, or sign-out at a time.
