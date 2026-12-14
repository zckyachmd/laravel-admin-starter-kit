# Account profile

Administrators can edit their display name in the Dashboard’s Account panel.
The email field is read-only. A successful save uses the identity returned by
the server to update the form, welcome heading, and sidebar.

Validation and request errors are shown in the workspace language. When the
session has expired, the workspace shows the sign-in form. A CSRF failure
triggers a session check. Each save attempt sends at most one PATCH.
