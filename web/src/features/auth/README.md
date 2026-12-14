# Phase 1A identity UI

The route registry can mount `AuthPage` from `auth-page.tsx` and pass the current locale as `en` or `id`. The default locale is English. The page reads the current session before showing the sign-in form or the signed-in identity and sign-out control.

The adapter uses the shared same-origin client. Each explicit sign-in or sign-out attempt first obtains the CSRF cookie and sends its decoded value in `X-XSRF-TOKEN`. Login success and an existing-session response both trigger a session read. A 419 prompts a fresh attempt. Invalid credentials and disabled accounts share one sign-in message.

## Password recovery draft

`password-recovery-forms.tsx` exports two standalone EN/ID forms for local synthetic fixtures. This checkpoint leaves them unmounted. The parent owns the supplied `onBack` navigation and unmounts the form when the user leaves.

Keyboard order follows the fields, submit, then Cancel. While a callback is pending, fields are read-only and submit retains keyboard focus when activated, with repeat submissions and Cancel blocked. Loading and success use a status region outside the busy form. Errors use an alert, and a password mismatch is linked to the confirmation field until either password is edited. On success, focus moves to Back to sign in. For a missing reset link, Back to sign in is the only control and references the error text.

The injected `request` callback sends `{email}` to `POST /api/v1/auth/forgot-password` and returns the 202 status and `{message}` body. The form displays its own generic localized success copy. The injected `reset` callback sends `{email, token, password, password_confirmation}` to `POST /api/v1/auth/reset-password` and returns 204 on success. Callbacks return known failure statuses (404 disabled, 409 active session, 419 CSRF, 422 validation or unusable reset link, and 429 rate limit) and reject unexpected failures. The forms display only local messages and leave the user signed out after a successful reset.

Any future integration requires approval. The parent should use the generated API client with strict same-origin CSRF and require `X-Password-Recovery-Enabled: true` on the existing 204 response from `GET /api/v1/auth/csrf` before making recovery available. For `/reset-password#token=…&email=…`, pass the supplied fragment to the pure `parseRecoveryFragment` function, then immediately replace the history entry with the same URL without the fragment, even on invalid links. Keep the parsed values in memory for the current reset view only. Never send the fragment in an HTTP URL or put the values in storage, navigation state, logs, or analytics.

The isolated local preview draft mounts both forms only through the loopback Laravel QA endpoints. See the repository recovery guide for guard conditions, fixture setup, and disposable mail handling. The normal login does not display a recovery link.
