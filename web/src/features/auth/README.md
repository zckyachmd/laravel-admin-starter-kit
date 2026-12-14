# Phase 1A identity UI

The route registry can mount `AuthPage` from `auth-page.tsx` and pass the current locale as `en` or `id`. The default locale is English. The page reads the current session before showing the sign-in form or the signed-in identity and sign-out control.

The adapter uses the shared same-origin client. Each explicit sign-in or sign-out attempt first obtains the CSRF cookie and sends its decoded value in `X-XSRF-TOKEN`. Login success and an existing-session response both trigger a session read. A 419 prompts a fresh attempt. Invalid credentials and disabled accounts share one sign-in message.
