# UI/UX baseline: preserve the existing product experience

Use the previous Laravel Web Starter Kit as the visual reference. Reimplement the desired behavior with React primitives rather than porting Blade presentation. A review of one screen or viewport does not establish full parity.

## Reference and coverage

- [Pinned design contract](https://github.com/zckyachmd/laravel-web-starter-kit/blob/b2cd6864c72e4fda82087b5adaeb93b6cc7e7949/DESIGN.md) and [visual review log](https://github.com/zckyachmd/laravel-web-starter-kit/blob/b2cd6864c72e4fda82087b5adaeb93b6cc7e7949/docs/DESIGN-SYSTEM-VISUAL-REVIEW.md).
- Retain Plus Jakarta Sans with fallbacks, semantic neutral palettes and restrained accents, control/overlay/panel radii 12/16/20, established density and spacing, 44px narrow touch targets, and clear focus/error states.
- Shell: familiar sidebar groups, collapse behavior, active state, topbar and account menu, focused drawer on mobile, and no navigation entries the account cannot use. Dashboard, account, users, and auth are separate parity reviews.
- Login: same task hierarchy, copy tone, field labels/feedback including loading and errors, keyboard path, and display options appropriate to the existing workflow. Auth behavior is governed by server policy independently of visual fidelity.

## Theme customization

- Edit `web/src/styles/theme.css` to change basic colors, typography, and elevation. Use the left and right values of `light-dark()` for light and dark mode. The inset desktop workspace has named surface overrides; Auth and Dashboard heroes intentionally have distinct palettes in the same file.
- Use the existing shadcn/ui primitives in `web/src/components/ui/` first. Component and feature styles own layout, not new palette literals. Brand assets and flags retain their own colors.
- Check Auth, Dashboard, and signed-in overlays after palette changes, in both color schemes. `web/tests/e2e/theme-palette.spec.ts` exercises an alternate root palette without modifying those components.

- Keep public authentication and pre-workspace gates in the Auth layout family (`AuthLayout` and the recovery frame). Use `PortalLayout` only for the authorized workspace. `ErrorLayout` owns full-screen offline, unavailable, startup-reload, and client not-found surfaces; it shares the public header/footer controls without mounting the Auth or Portal shell. Validation, access requests, and recoverable in-workspace errors stay in their own layout.
- Keep global styles for theme tokens, base rules, viewport insets, and motion preferences. Keep workspace-specific inset treatment, navigation, and footer layout with the shell; keep feature states and overlays beside their consumers. Existing browser preference keys and theme state attributes are not CSS naming conventions and should stay stable.

## Acceptance

Compare the same screen, state, theme, locale and viewport using synthetic
data. Cover desktop at 1440 CSS px and phones at 320 and 390 CSS px. Test
keyboard navigation, focus and focus restoration, long labels, loading,
empty and error states, as well as light and dark themes. Record intentional
departures and stop temporary preview servers after review.

## Workspace and startups

- Keep the familiar navigation groups, compact desktop rail and keyboard-accessible mobile drawer. Shell visibility does not grant access. Keep actions, account controls and notification data tied to supported features.
- Preserve the inset desktop frame, restrained panel elevation and full-width mobile frame. Keep the workspace topbar and footer in place when desktop content scrolls.
- Command Search uses the same accessible destinations as navigation, including Account section links. Return focus to the launch control when the dialog closes.
- Use shared Radix dialogs and the shared Sonner wrapper. Keep authentication and confirmation behavior independent from visual changes. Build version text is optional and public; never use build variables for secrets.
- Show a public startup surface without private content. One delayed progress indicator covers startup and redirects; finish over the first usable view, respecting reduced motion. Keep sign-in, access-denied and unavailable outcomes distinct.

Within the authorized workspace, use the same destination groups for sidebar,
command search, and breadcrumb labels: Workspace, Access, Monitoring, and
Administration. Account and Help remain outside the sidebar. Team selection
changes Directory and Activity scope, not their URLs. Settings and
Diagnostics are instance tools; Account uses the signed-in user. Don't add a menu item
without a corresponding screen. Use the server's current session navigation
grants, replace them on a successful scope switch, and hide restricted links
when a grant is absent. Navigation visibility is not an API permission check.

Use the full-screen error story only when the main surface is unusable. Show
one plain status, one useful action and quiet line art (below the action on
phones). Route errors stay generic; never render raw exceptions or paths in
the fallback. Unknown direct URLs keep their server HTTP status, and retries
only re-open the document or repeat an access check, never a write.

## Mobile dialogs with the keyboard open

When the keyboard substantially reduces the visual viewport, keep shared overlays
and native confirmation forms inside that visible area. Command Search keeps its
input and close action visible while only results scroll. Form dialogs scroll the
focused field into view inside the dialog, not by deliberately moving the page.
On phones, Command Search starts below the top safe area so it does not change
position merely because the keyboard opens; it follows the visual viewport only
if the browser pans it. Other dialogs restore their usual placement after the
keyboard closes, and pinch zoom is
left alone. The regression suite simulates a resized and panned viewport; physical
iPhone PWA behavior requires a device check.

## Pinned team footer

The R24 team footer is one compact band aligned with the workspace footer.
Only navigation scrolls in both the desktop sidebar and the mobile drawer.
Keep the team mark visible in the collapsed rail; display the full name visually
when space allows and retain it as the accessible label. The single-team runtime
shows the active team without a chevron or a control that cannot switch teams.
When there is no active team and no workspace to select, omit the band.
The approved R25 team switcher keeps the desktop panel attached to that band,
and on phones replaces the drawer contents rather than stacking a second overlay.
Application-wide access is visually separate from teams, and the single mobile
Back control restores focus to the selector. The panel uses 140 ms entry and
120 ms exit transitions in its anchored direction, with no reduced-motion animation.
The session change is confirmed before success; on a transient failure keep the
current scope and offer retry in the Sonner toast.

## Shared Portal alerts

Every signed-in page has the same alert slot before its title and page content.
Workspace notices use the shared alert component there; field errors stay next
to their controls. The connectivity live region remains mounted so changes are
announced, but an empty slot takes up no space.

## Deferred Portal pages

Dashboard and signed-in chrome load together. Account, Users, and Portal
Settings download their page code only on entry; a delayed local fallback does
not displace the header, navigation, or alerts. Deep-link focus waits until
the target page mounts. This does not defer session or permission checks.

## Account cards

Profile retains its hero with separate identity and related-settings cards. Security lists sign-in methods in one card, with aligned actions and a shortcut to sessions. Preferences, Security, and Sessions share a card header and row rhythm. Preferences keeps the timezone choice without a static clock preview. Email verification is address metadata, separate from email actions. The authenticator setup key is selectable in step 2, with a copy action beside it and a way back to the QR when available.

The Profile hero shows a verification badge beside the name only when the server confirms the email is verified. The badge has a keyboard-accessible tooltip. The authenticator row contains the active state and one Manage 2FA button. Its anchored menu offers Regenerate backup codes and Turn off 2FA; the selected action opens its own confirmation dialog. Setup creates a local PNG QR; downloaded backup codes record the account and generation time.

Passkey management keeps the device list, add form, and removal confirmation as separate views within one dialog. The optional test action is not shown; registration and passwordless sign-in still use WebAuthn.

### Error and sign-in branding

- Set the deployment’s public **APP_NAME** on the API. Sign-in and error screens use that same value, not a separate web label. The browser remembers only the validated public name so a later cold error/offline visit can still show it. A first visit without a response or a browser that disallows storage uses the localized label “Application”/“Aplikasi”.
- To publish a custom header logo, add a regular PNG file at `web/branding/logo.png` (max. 512 × 512, 64 KiB) and rebuild the web image or restart Vite. The same artwork is embedded in the sign-in and error header, both sidebar variants, and the public offline snapshot; it is never fetched from a remote URL or drawn from profile data. Without a loadable logo, the sidebar and headers show the public name’s initial. The PWA installation icons are separate assets and are not substituted as a custom header logo.
- The offline document follows device language and appearance changes across open tabs. An explicit language on the interrupted URL stays pinned unless changed in that tab. With JavaScript/storage unavailable, the manual fallback still works without borrowing an account preference.

### Dismissing feedback

Use the shared Alert for in-context feedback. It uses one keyboard-accessible
close control: shown on hover or focus on desktop and always visible on touch.
Closing a notice leaves its `AlertAction` controls available. Warnings and
errors do not dismiss themselves. Noncritical confirmations may opt in to a
12-second timeout (longer than a toast), deferred while the alert is hovered
or focused. Field validation, loading indicators, and dedicated error screens
are not disposable notices.

In the user directory, change sorting from the column header rather than in
the filter panel. Team filters support typing and keyboard selection; search
and filters still apply to server results. Scroll mode displays the end marker
only after reaching the end of the scroll area. User details retain their URL
and tab structure in a shared drawer, full-screen on narrow viewports.

Keep pagination controls in one line where the table has room; narrow tables
use one line for the result range and page size, and a second centered line for
navigation. Scroll mode has no persistent footer or reserved empty strip:
loading, retry and the end marker are inline in the scrolling area only when needed.
