# Phase 1A identity UI

The route registry can mount `AuthPage` from `auth-page.tsx` and pass the current locale as `en` or `id`. The default locale is English. The page reads the current session before showing the sign-in form or the signed-in identity and sign-out control.

The adapter uses the shared same-origin client. Each explicit sign-in or sign-out attempt first obtains the CSRF cookie and sends its decoded value in `X-XSRF-TOKEN`. Login success and an existing-session response both trigger a session read. A 419 prompts a fresh attempt. Invalid credentials and disabled accounts share one sign-in message.

## Optional password recovery

`PasswordRecoveryPage` mounts the EN/ID request and reset forms only when Laravel exposes password recovery. The default deployment leaves recovery off.

Keyboard order follows the fields, submit, then Cancel. While a callback is pending, fields are read-only and submit retains keyboard focus when activated, with repeat submissions and Cancel blocked. Loading and success use a status region outside the busy form. Errors use an alert, and a password mismatch is linked to the confirmation field until either password is edited. On success, focus moves to Back to sign in. For a missing reset link, Back to sign in is the only control and references the error text.

The injected `request` callback sends `{email}` to `POST /api/v1/auth/forgot-password` and returns the 202 status and `{message}` body. The form displays its own generic localized success copy. The injected `reset` callback sends `{email, token, password, password_confirmation}` to `POST /api/v1/auth/reset-password` and returns 204 on success. Callbacks return known failure statuses (404 disabled, 409 active session, 419 CSRF, 422 validation or unusable reset link, and 429 rate limit) and reject unexpected failures. The forms display only local messages and leave the user signed out after a successful reset.

The adapters use the generated API client, same-origin cookies, and typed CSRF headers. The Laravel login document declares available recovery through account-password-recovery metadata. For `/reset-password#token=…&email=…`, pass the supplied fragment to the pure `parseRecoveryFragment` function, then immediately replace the history entry with the same URL without the fragment, even on invalid links. Keep the parsed values in memory for the current reset view only. Never send the fragment in an HTTP URL or put the values in storage, navigation state, logs, or analytics.

Recovery uses the application’s default mailer and still requires HTTPS and an asynchronous queue. Test with synthetic accounts and Mailpit in development.

## R15/R16 public-auth visual baseline

Auth uses one password-first card. Passkey is an alternate view of that card; selecting it never sends an authentication request. Password visibility composes the shared Input Group and ghost Button, reuses localized labels, and does not submit. Authentication sessions, capabilities, passkey verification and recovery policy remain server-controlled. “Remember me” is unchecked by default and shown only when the server supports persisting the same revocable database session. The native long-lived Fortify recaller remains disabled.

Auth banners compose the [shadcn/ui Alert slots](https://ui.shadcn.com/docs/components/base/alert). Override `--alert-background`, `--alert-border`, `--alert-foreground`, and `--alert-icon` by surface or variant; individual validation errors still use FieldError. A secondary Auth screen places its back action above the heading on the leading edge.

When the browser reports it is offline, startup does not send a session request.
The access gate explains the connection issue and rechecks when the browser
comes online. A failed check while online still shows the access retry message.
This only applies after the document and bootstrap load; it does not cache
private data or enable offline sign-in.

## Language and appearance across tabs

Before sign-in, language and appearance are browser preferences and update in
other tabs on the same origin/profile. An explicit `?lang=en` or `?lang=id`
from a link stays in effect for that tab; ordinary guest navigation does not
create an explicit override. Guest choices never write account preferences.

After sign-in, Account → Preferences (and the workspace appearance toggle)
save to the authenticated account. A successful language/appearance write
signals other same-origin tabs to reload their own preferences through the
account-bound API. The signal stores no actor, cookie or preference values.
There is no polling or cross-device push: another device sees new settings on
its next authenticated preferences load (for example, after reopening or
refreshing the workspace). System appearance still follows each device.

The document starts with the known public brand (or a localized generic app
label), not the title of a route that may redirect. A workspace title is first
published after resolving its authenticated account language or an explicit
URL override; within the workspace the previous title stays until the next
route has a title ready. Error screens publish their own title. The offline
document uses the public/browser language only, and no account language or
identity is written to storage to produce a warmer boot.
Authentication submissions wait for the current attempt to finish and honor the server’s `Retry-After` on rate limits. A request-wide 429 shows one Sonner toast without losing the current input; field validation stays inline. No form is submitted again automatically.
