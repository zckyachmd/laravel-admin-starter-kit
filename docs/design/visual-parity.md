# UI/UX baseline: preserve the existing product experience

Status: owner direction accepted 2026-12-14, visual parity not yet signed off. The previous Laravel Web Starter Kit is the reference for UI/UX; the greenfield architecture is not permission to redesign it. Reimplement the desired behavior with React primitives; do not port Blade presentation or migration bridges. Read the old source and compare to captures before accepting any new screen. Existing candidate screenshots are evidence; they do not establish approval of every visual variation.

## Reference and coverage

- [Pinned design contract](https://github.com/zckyachmd/laravel-web-starter-kit/blob/b2cd6864c72e4fda82087b5adaeb93b6cc7e7949/DESIGN.md) and [visual review log](https://github.com/zckyachmd/laravel-web-starter-kit/blob/b2cd6864c72e4fda82087b5adaeb93b6cc7e7949/docs/DESIGN-SYSTEM-VISUAL-REVIEW.md).
- Retain Plus Jakarta Sans with fallbacks, semantic neutral palettes and restrained accents, control/overlay/panel radii 12/16/20, established density and spacing, 44px narrow touch targets, and clear focus/error states.
- Shell: familiar sidebar groups, collapse behavior, active state, topbar and account menu, focused drawer on mobile, and no navigation entries the account cannot use. Dashboard, account, users, and auth are separate parity reviews.
- Login: same task hierarchy, copy tone, field labels/feedback including loading and errors, keyboard path, and display options appropriate to the existing workflow. Auth behavior is governed by server policy independently of visual fidelity.

## Theme customization

- Edit `web/src/styles/theme.css` to change basic colors, typography, and elevation. Use the left and right values of `light-dark()` for light and dark mode. The inset desktop workspace has named surface overrides; Auth and Dashboard heroes intentionally have distinct palettes in the same file.
- Use the existing shadcn/ui primitives in `web/src/components/ui/` first. Component and feature styles own layout, not new palette literals. Brand assets and flags retain their own colors.
- Check Auth, Dashboard, and signed-in overlays after palette changes, in both color schemes. `web/tests/e2e/theme-palette.spec.ts` exercises an alternate root palette without modifying those components.

## Initial Mac review

New portal e64d050 was run as an isolated static demo in ChatGPT's in-app browser on the Mac. Compared against the previous repo's checked-in workspace/primitive evidence; the old full app was not started. No Chrome profile was used. The new generic green-tinted shell, system type, minimal menu and placeholder hierarchy are technical scaffolding, not an approved design. The old design has neutral surfaces, Plus Jakarta Sans, fuller navigation/app actions, and clearer control hierarchy. Do not promote the placeholder as canonical.

## Acceptance

Before merging visual surfaces, run both demos with synthetic data only, one at a time if the Mac is busy; use the verified intended browser profile or the in-app browser. Capture the same screen, state, theme, locale and viewport (at least 390 and 1440 CSS px). Compare sidebar/topbar, long labels, form states and focus, test keyboard/drawer and dark/light; record differences, what is intentional, and what is fixed. Styling or navigation changes away from the old reference require owner approval. Stop temporary preview servers afterwards.

## Live integration checkpoint · 2026-12-14

Branch `integration/live-admin`: browser captures from Laravel running on Mac against a throwaway SQLite database with one fictional account. Verified real sign-in, admin dashboard session, sign-out, and guest redirect on reload. Capture used ChatGPT's in-app browser, not a Chrome profile. The temporary server and fixture are not required to reproduce the normal install.

This is an early functional integration: neutral semantic colors, Plus Jakarta Sans with fallback, and old control/panel radii are used; the full navigation, account menu and responsive shell parity still need review. No older demo was run in this checkpoint. No deployment or merge to main.

## Login frame candidate

The candidate restores the legacy frame hierarchy only: a branded header and footer, side-by-side intro and form on desktop, and a single-column form on phones. The frame uses the common palette and control styles without replacing auth behavior. The language control uses the existing EN/ID URL selection. It adds no reset, MFA, passkey, or guest theme setting.

Focused auth tests, TypeScript, build and live isolated Laravel shell/assets HTTP checks passed. Browser parity, keyboard interaction in a browser, 320/390/1440 px captures, and comparison in both color schemes remain review gates; this candidate is not parity sign-off.

Root live review on the Mac (in-app browser; no personal Chrome profile): the dark EN login displayed the two-column frame at the 1280 px default desktop width; the dark ID login displayed a single-column form at 390 px. At 320 px the controls were still present in the accessibility tree, and Tab followed by Enter moved focus from the skip link to the form container. Matched legacy screenshots, light mode, a 1440 px comparison, and an end-to-end sign-in check were not part of this review. Keep the candidate separate from main until visual parity is reviewed.

### Combined login and portal review

Compared the integrated build against archived legacy dark login captures at 1440×900 and 390×844. The login moves closer to the old frame and type hierarchy, with its two-column desktop layout, single-column mobile form, and accessible keyboard password visibility control. The new version retains its own branding, email-only credentials and semantic palette. Unsupported reset, remembered login, and guest theme controls remain absent instead of being displayed as placeholders.

In the signed-in local browser the grouped navigation, account and session panel worked, and saving the Light theme displayed a light portal on mobile. The 390 px login showed no horizontal overflow; Enter on the visibility control masked, revealed, and re-masked the field. Sign-in and sign-out succeeded with a synthetic account. All 117 web tests, TypeScript and the production build passed. A light-theme legacy comparison and parity audit of the other screens remain open.

### Login increment acceptance

On the navigation baseline `afa2431`, all 117 web tests, TypeScript, the production build and diff checks passed. A disposable Laravel instance rendered the actual login in light mode at 320 and 1440 CSS pixels, with no horizontal overflow. The local HTML theme setting was only used to choose the existing CSS palette and was not committed; no OS setting was changed. Live sign-in and sign-out worked. Combined with the earlier dark/reference/keyboard checks, this qualifies the login layout increment for main without claiming full cross-module or light-reference pixel parity.

### R24 signed-in shell

The signed-in layout uses a 208 px sidebar, a 56 px rail, and a focused modal navigation drawer below 768 px. Navigation items, account links and optional controls are supplied by workspace composition; a sublist only exists when its approved links exist. Layout visibility is not authorization. No team switch or notification bell is rendered without a working control supplied by its feature.

Language uses the same saved account preference and URL override precedence as the account form; the direct theme control uses the current system/light/dark setting and shared reveal animation, respecting reduced motion. Signing out remains the same guarded action in the account dropdown. The footer is a continuous 36/44 px desktop/touch band; optional actions belong to the actual Help and release-version features, with no placeholders.

### R24 Portal shell and Dashboard acceptance

- Keep the Dashboard overview separate from Account; the Account route reuses existing profile, security, and preferences without changing their API.
- Compare the signed-in shell against the approved R24 desktop and mobile references: preserve a compact navigation rail, keyboard-expandable submenus, one action group in the topbar, and a full-width footer. Use the existing session and preference controls; a shell redesign does not change Laravel authorization.
- Search commands indexes the Portal navigation and account section links that the shell actually supplies. Its no-results state suggests a small set of available destinations instead of inventing matches, and displays the real parent menu in each result. Test keyboard return focus, direct route reload, and width at 320 px.
- Use a single shadcn/ui Sonner wrapper. Team-specific feedback is not enabled until the API can safely change the active team; current permissions still use the default team. No fake team or notification data is rendered. Notification inbox and durable account-level time zone require separate API contracts; the Dashboard uses the device zone in the current integration.
- Build metadata for Version is optional and public. Help may show a public administrative email only when explicitly configured. Do not use either build variable for secrets.

### Legacy frame and card follow-up

The pinned legacy frame (b2cd686) separates the sidebar from an inset, rounded desktop workspace; its dashboard specimen uses a wider primary panel, one smaller companion, and token-based card edges. R24 initially ran the workspace to the viewport and used equally wide, tightly packed cards. Restore the desktop frame and 20 px panel radius, use a 3:2 dashboard split on wide screens, and give cards a restrained elevation and a distinct header. Keep R24's compact sidebar/footer and the edge-to-edge mobile shell. The welcome, device clock, links and data are unchanged.

### Portal scale, motion, and footer

Keep the inset desktop frame. Give the sidebar identity room for a localized second line and increase reading sizes and hit areas without changing the rail or permissions. The dashboard and overlays use short, non-looping transitions; reduced motion removes them. The footer shows the configured build version as noninteractive text (or an explicit unavailable state). Team switcher slots remain optional and are not wired to a default-team-only authorization model.

### Shared dialogs

Use the shadcn-style Radix primitive in `web/src/components/ui/dialog.tsx` for new Portal dialogs. The shared content handles overlay, placement and motion; the header provides a labeled, centered close target. Search uses a top-anchored dialog on desktop and mobile; account and notification sheets remain bottom-anchored. The mobile account menu uses the same sheet primitive. Existing sensitive confirmation workflows are unchanged.

### Desktop frame depth

The active Chrome review found that Dashboard cards had a light shadow but the Settings panel was effectively flat. On desktop only (1024px and wider), the outer surround, workspace border, and content-cards use different tones and two restrained elevation layers. This applies to normal Portal panels and Dashboard cards, not dialogs or public auth. Mobile remains edge-to-edge.

### Shell interaction follow-up

Match the legacy workspace's desktop scroll model: the topbar and footer stay in the frame while the content alone scrolls. On smaller screens the page still scrolls normally. The rail changes width in one layout pass; small opacity and translation transitions carry the motion without repeatedly resizing the dashboard or headings. Help has a text-link hover and a distinct pressed state. Account actions share aligned icons and a red divider for Sign out on desktop and in the mobile sheet.

### Desktop scale and frame calibration

The legacy Chrome capture sets the reference: a warm neutral surround, a single soft frame edge, and a clear heading-to-card hierarchy. Keep the outer edge in the shadow rather than stacking a physical border and a second edge. Share the desktop heading scale across Dashboard and inner Portal pages. Reduce the hero height and card spacing slightly without shrinking touch targets or changing mobile styling.

### Collapsed rail and notification entry point

The collapsed navigation track must stay within 56 px even when the current page has submenus. Center the icon inside the rail, open the menu just outside it, and use compact selection styling in the flyout. The topbar bell is visible to match the accepted shell. It opens a themed panel or mobile sheet with explicit unavailable copy when no inbox is connected; do not show unread counts or sample events.

The signed-in workspace publishes its localized page title through the shared route chrome. It uses the same locale as the breadcrumb (URL override, then saved account preference, then browser fallback). Guest titles continue to use the public locale.

### Entry loading and desktop rail polish

Show the dedicated session-loading view before access is established; this does not replace the access-denied, unavailable, or sign-in screens. Desktop rail toggles capture one before/after snapshot where supported, so the content layout commits once rather than animating grid width frame by frame. Reduced motion and browsers without snapshot transitions use the immediate layout change. The desktop frame uses tonal separation without an outer shadow; interior panel elevation remains deliberately light.

The revised access-loading view is centered and unboxed, with a single indeterminate indicator and a static Reduce Motion treatment. The rail now animates its live column instead of cross-fading whole-page snapshots. Collapsed controls keep a fixed inline size and leading alignment during motion; the regression test verifies intermediate widths and stable icon centers.

### Unified startup surface

The initial Portal canvas contains no private content. It displays a thin progress bar only if startup is still pending after 200 ms, with no minimum display time. One indicator spans startup and automatic redirects. It advances once to a cap below completion, then fills and fades when the first real view appears. Reduced motion keeps a static indicator. Access-denied, unavailable, and sign-in remain distinct outcomes.

The public capability probe and router bundle download concurrently; the router still waits for validated deployment paths before registering routes. An authenticated Portal entry asks the session endpoint for initial account preferences using `Prefer: include-account-preferences`. The server includes preferences only after the existing session/access checks and the same account permission used by the standalone endpoint. Older responses without preferences use the standalone read. Authenticated responses are not cached, and preference updates or session revalidation continue to use their existing paths. The initial React effect defers to a microtask so discarded Strict Mode setups start no network request.

### Mobile dialogs with the keyboard open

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

### Pinned team footer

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

### Shared Portal alerts

Every signed-in page has the same alert slot before its title and page content.
Workspace notices use the shared alert component there; field errors stay next
to their controls. The connectivity live region remains mounted so changes are
announced, but an empty slot takes up no space.

### Deferred Portal pages

Dashboard and signed-in chrome load together. Account, Users, and Portal
Settings download their page code only on entry; a delayed local fallback does
not displace the header, navigation, or alerts. Deep-link focus waits until
the target page mounts. This does not defer session or permission checks.

## Account cards

Profile retains its hero with separate identity and related-settings cards. Security lists sign-in methods in one card, with aligned actions and a shortcut to sessions. Preferences, Security, and Sessions share a card header and row rhythm. Preferences keeps the timezone choice without a static clock preview. Email verification is address metadata, separate from email actions. The authenticator setup key is selectable in step 2, with a copy action beside it and a way back to the QR when available.

The Profile hero shows a verification badge beside the name only when the server confirms the email is verified. The badge has a keyboard-accessible tooltip. The authenticator row contains the active state and one Manage 2FA button. Its anchored menu offers Regenerate backup codes and Turn off 2FA; the selected action opens its own confirmation dialog. Setup creates a local PNG QR; downloaded backup codes record the account and generation time.

Passkey management keeps the device list, add form, and removal confirmation as separate views within one dialog. The optional test action is not shown; registration and passwordless sign-in still use WebAuthn.
