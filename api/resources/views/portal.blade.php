<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="portal-prefix" content="{{ $portalPrefix }}" />
    <meta name="account-password-recovery" content="{{ $recovery }}" />
    <meta name="passkey-sign-in" content="{{ $passkeySignIn }}" />
    <meta name="robots" content="noindex,nofollow" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400..800&amp;display=swap" />
    <title>Laravel Portal Starter Kit</title>
    {{ $assets }}
  </head>
  <body>
    <div id="root"></div>
    <noscript>This internal baseline uses JavaScript to display API status.</noscript>
  </body>
</html>
