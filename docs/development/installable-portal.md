# Install Portal for daily work

The objective is to let frequent operators launch Portal from their Dock,
Start menu, or browser app list without first finding a browser tab. The
installed app is a standalone window for the same HTTPS service. Kiosk mode
is optional and separate from installation. Portal still requires a live
connection; installation adds no offline data store or cache for protected
pages and API responses.

## Install, launch, and session

1. Open Portal on its canonical HTTPS origin. Local development on
   `localhost`/IPv4 loopback also qualifies for browser testing.
2. In Chrome, use its address-bar install control when shown, or
   **Cast, save, and share → Install page as app**. Browser labels and
   availability may vary. Installation is initiated by the operator, not by
   a custom prompt.
3. Open the installed app from the OS app list. It starts at the Portal
   Dashboard in a standalone window. If there is no valid session, sign in
   as usual, including any MFA required. An existing valid session in the
   same profile can be reused; installation does not create, extend, or
   strengthen a session. Logout or expiry still prevents access to the
   Dashboard and protected API.

## Deployment and acceptance

- Serve the metadata endpoint at `/manifest.webmanifest` for a root
  deployment. For `PORTAL_PREFIX=portal`, the HTTPS server should serve the
  Laravel metadata route at `/portal/manifest.webmanifest` through FastCGI (see
  [HTTP routing](http-routing.md)). The installed name comes from `APP_NAME`;
  a browser may refresh an existing OS shortcut label on its own schedule. The manifest identity, start URL, and
  scope resolve relative to that URL: `/` and `/dashboard`, or `/portal/`
  and `/portal/dashboard`. The document picks the exact endpoint using
  the validated runtime prefix, with no web rebuild for a prefix change.
  Keep the selected origin and prefix stable for installed shortcuts.
- Verify manifest MIME type, both 192px and 512px PNGs, standalone display
  mode, and the scoped launch paths on both deployment shapes. Run
  `npm --prefix web run test:e2e -- pwa-installability.spec.ts`, then
  `CROSS_APP_PORTAL_PREFIX=portal npm --prefix web run test:e2e -- pwa-installability.spec.ts`.
- On a supported browser/OS, acceptance also requires installing from the
  browser, opening the app from the Dock/Start menu, closing and relaunching,
  and verifying guest and logout behavior. The Chromium protocol
  installability check is **not** proof of OS shortcut creation.
- Confirm install alone does not register a service worker and no offline
  content is promised. When Web Push is explicitly enabled, its notification-only
  worker is served at `/sw.js` (root) or
  `/<PORTAL_PREFIX>/sw.js` and uses that path's directory as scope.
  Move its HTTPS location in tandem with the manifest. It does not intercept
  page or API requests. Existing opted-in workers update in place at the same
  scope on the next successful app boot; an update may wait while a tab controlled
  by the previous worker stays open. The app does not unregister workers, ask for
  notification permission again, or create a second registration. The previous
  script URL is not served as an alias. The manifest URL changes but the resolved
  app ID and launch path stay the same.

- For the starter sample icons, export `web/src/assets/pwa/icon-source.svg`
  to `web/public/icons/icon-192.png` and `web/public/icons/icon-512.png` at the indicated
  dimensions; keep the mark within the safe area for masks. Edit the SVG, not the PNG exports.

References: [Chrome installation criteria](https://developer.chrome.com/blog/update-install-criteria),
[MDN installability guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable),
[Service Worker registration](https://www.w3.org/TR/service-workers/#service-worker-container-register),
and [manifest scope](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/scope).
