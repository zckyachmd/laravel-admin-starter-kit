# Starter Kit Design

This is the product UI baseline for the Starter Kit. Use it before building or changing a screen. Implementation files own exact tokens and behavior; this document explains which pattern to use. Design proposals in chat or PDFs are not implementation requirements until approved.

## Start here for new work

1. **Name the task and entry point.** Identify the route, who can access it, what they need to do, and the data or permission the API supplies. Keep read-only, unavailable, and not-yet-implemented distinct. A design preview must not imply an unsupported action is available.
2. **Find the nearest shipped pattern.** Check `components/ui/`, the matching feature, and the [shared component audit](docs/design/shared-components-audit.md). Reuse the existing primitive and tokens before adding a dependency, variant, or custom behavior. Write down why an extension is needed.
3. **Specify the states before styling.** Plan default, loading, empty, error, long text, narrow width, and read-only where relevant. For interactive controls, sketch desktop/mobile placement, hover/focus/pressed/disabled, keyboard and touch, and focus after close or navigation.
4. **Decide whether design approval is needed.** A new surface, layout change, or changed primary action needs a current-versus-proposed preview before implementation. A small sizing/copy fix can follow the existing pattern; don't use it to silently redesign neighboring screens.
5. **Implement at the right layer.** Put primitive fixes with the component, feature styling in the feature, translations in EN/ID files, and permission checks in the API. Preserve the existing interaction contract unless a change was approved. Do not introduce a second implementation of the same behavior.
6. **Show evidence.** Attach actual before/after at the relevant widths and report which states, browser, keyboard/touch and tests were verified. Say what was not tested (for example physical iPhone). Update this baseline only for decisions that should govern future work.

Review handoff template: `Route / user goal → existing component + variant → relevant states → behavior and focus → captures/tests → release status.`

## 1. Foundations

- **Reuse before inventing.** Start with the local component, then check the official [shadcn/ui Radix catalog](https://ui.shadcn.com/docs/components). Prefer a small variant or composition over a second implementation. Preserve product behavior, focus, and accessibility when adapting a recipe. Don't overwrite local components in bulk.
- **One source per concern.** [theme.css](web/src/styles/theme.css) owns semantic colors, typography, and shared shadows. Shared UI primitives live in [components/ui](web/src/components/ui/); layouts and features own their local styles. See [style and locale ownership](docs/design/web-styling.md) and the [shared component audit](docs/design/shared-components-audit.md).
- **Typography and hierarchy.** Use the existing app font (Plus Jakarta Sans, system fallback) and type tokens. One page title, a concise description when useful, then the content. A heading must not take focus on ordinary page load. After an action, return focus to the originating control or a useful visible fallback.
- **Spacing.** Align related controls on the same baseline. Reuse existing spacing rather than inventing a scale in each component. Remove gaps that don't communicate grouping, but keep sufficient space between explanation and action. Aim for at least 44 × 44 px for touch targets on compact screens; the visible glyph can be smaller.
- **Color.** Use semantic roles such as panel, text, muted, border, and danger. Use a readable label for status, not color alone. Check light and dark deliberately. Reuse tokens rather than adding literal colors per component.
- **Copy.** Use action-and-object labels for actions and short status text for outcomes. A badge, tooltip, or explanation needs a purpose; don't repeat the same data across a header, banner and body. Maintain EN/ID parity in per-feature locale files.

### Corner radius

Adjacent controls in one toolbar use the same radius and state treatment. Nested, parallel corners follow the concentric relationship:

```text
inner radius = max(0, outer radius − edge inset)
```

The inset is the distance between the two corresponding borders, including the outer border and padding where applicable. Example: a 12 px menu plus a 4 px edge inset yields 8 px items. This is a rule for genuinely nested edges, not a reason to make every control inside a loose card nearly square. See [Apple's concentric-corner geometry](https://developer.apple.com/documentation/swiftui/geometryproxy/concentriccornerradii%28in%3A%29) and [shadcn radius tokens](https://ui.shadcn.com/docs/theming).

| Users directory part | Radius |
| --- | --- |
| Peer stats and table cards | 16 px |
| Search, Filter and Export controls | 14 px |
| Filter panel, compact select and menu surfaces | 12 px |
| Items inset 4 px from a 12 px menu or select edge | 8 px |
| Avatar/status badge | Circular or pill only where it carries that visual meaning |

Keep fill, border and focus treatment inside the same rounding in idle, hover, pressed, expanded, disabled and keyboard-focus states. Apply this scale to the Users surfaces above; don't blindly change other screens that have their own semantic variants.

## 2. Layout and navigation

| Area | Baseline |
| --- | --- |
| **Auth** | Shared auth shell for sign-in, passkey, registration and recovery. Consistent appearance/language controls. Use app branding when configured; put support contact in the shell footer and keep Back light. Keep form errors close to the field. |
| **Portal shell** | One desktop rail and one mobile navigation Sheet. Use the same logo/name/tagline across both. The team picker is separate from the system footer. Collapsed identity aligns with the navigation icon axis. |
| **Branding** | `APP_NAME` supplies the app name. Use `web/branding/logo.png` when present; fall back to the app-name initial. `VITE_BRAND_TAGLINE` is optional public, non-secret copy; unset uses the localized default. See [environment configuration](docs/development/environment.md). |
| **Team scope** | In mobile navigation, switch between navigation and Choose team inside the same Sheet. Back restores focus and doesn't create another overlay. When Teams is disabled, omit the control and its space. Application-only access is a static label, not a dead button. |
| **Breadcrumb and search** | Parent breadcrumbs are links; current location is not. Dashboard is the first workspace destination when applicable. Use one command search flow on desktop and mobile, with keyboard access and no background scrolling when the overlay is open. |
| **Dashboard** | The welcome hero introduces the workspace without decorative home icons. Keep actions below in clear groups. In-session connectivity feedback uses one toast plus the service indicator, not a permanent duplicate warning banner. |
| **Account** | Keep Profile, Preferences, Security and Sessions distinct but visually consistent. Keep field editing, successful save feedback and session status separate. Security shows current factors without asking for an unnecessary extra step. |
| **Error and offline** | Use the shared error surface with app branding and a clear next action. Keep offline reload and reconnect behavior aligned with the service worker; reconnect should not unexpectedly lose the last page. |

## 3. Shared interactions

- **Button and field:** Share existing variants; decorative icons don't replace accessible names. Only genuinely destructive actions use the danger treatment. Validation should identify the relevant field, not just display a toast.
- **Select and search:** Use Radix Select for ordinary option lists. When the list needs search, use the existing searchable composition with the same trigger and option geometry. Only the searchable list gets search inside it. Keyboard navigation, Escape handling and touch selection must work.
- **Overlays:** Use a Dialog for a modal task or confirmation, Sheet for edge/navigation, Vaul Drawer for user detail, and a menu for commands. Keep focus inside the top layer and restore it on exit. A backdrop may dismiss an ordinary drawer; it must not silently discard an explicit confirmation. No layers behind the topbar or orphaned scroll locks. Cap to the visual viewport when the keyboard opens.
- **Motion:** Use movement from the edge the panel belongs to. Treat entry and exit separately and let explicit close restore route, filters and focus after exit. Respect system and app Reduce Motion. Never make active focus or layout depend on animation.
- **Tooltips:** Anchor near the relevant icon or label; small floating overlap is acceptable, but no layout shift. Support hover, keyboard and touch when the information has no other visible equivalent. Adjacent triggers must never show stale copy from the previous one. Keep critical instructions visible without a tooltip.
- **Feedback:** Reuse the app Sonner and notification inbox. Foreground toast and background push are separate delivery paths, not two alerts for the same event. Keep optional actions consistent with other rows. Use an alert for a persistent, actionable condition; no duplicated inline banner for a transient success.

## 4. Users directory

- **Stats:** One panel with Total as the strongest metric, then Active and Disabled as peer labels. On narrow screens Total stays above the two peer metrics. Use a small centered Total icon; Active and Disabled need no colored leading dot. Their info icons align with the labels. Account status isn't presence; counts do not change with directory filters.
- **Toolbars:** Search plus Filter and Export. No toolbar sort or visible debug mode switch. Sort belongs to column headers. Filters apply after a short debounce; offer reset only when meaningful. Show removable badges and the visible result count only when filters are active. Keep an accessible live count for search. If Export isn't allowed, avoid an empty grid cell.
- **Nested scroll:** In ordinary menus, popovers, inline filters and table viewports, let the containing page continue scrolling when the inner content reaches either vertical edge. Choose a nonmodal primitive for inline choices; a select primitive that locks the page is not suitable here. Keep horizontal containment separate where wide tables need it. Lock the background only for genuine modal surfaces (for example, confirmation, detail dialogs and modal command search). Do not add a global body lock or global overscroll override.
  - **QA gate:** With content that can scroll both inside and outside, use real wheel input at both edges of the inner surface and verify the actual outer scroll container moves. Check desktop and narrow mobile layouts, including sticky headers/footers; verify a real touch gesture on a device before claiming mobile touch parity. Also verify that modal scrolling does not move the background and nested dialogs restore focus and position.
  - **History loading:** Append after the user scrolls, keep loaded rows on failure, and retry only when the user asks. Do not let a scroll or a click intended for **Load more** become an implicit retry after an error.
- **Table:** Reuse the TanStack/shadcn table and server sorting/filtering. Load on scroll by default; no permanent table footer in that mode. Reveal the end indicator only after scrolling. Supported numbered routes use the compact pager. One result still has a modest minimum-height body. On mobile, secondary fields go into a detail row instead of compressing columns. Long names fit a line; full details remain accessible in the drawer.
- **Actions:** Kebab and context menu use the same permission-gated action list. Right-click positions at the cursor; keyboard and touch remain supported. Direct verification opens a confirm from the row menu. Deactivate/reactivate lives in the row menu, not Summary; sensitive changes need the authorized workflow and an audit reason.
- **Export:** CSV/XLSX are menu choices, respecting active filters. Request feedback is one toast per export request. Ready, failed and expired exports use the standard notification row; an expired action doesn't silently start a new export.
- **Drawer:** The detail drawer is one flat surface, docks against the right edge with no outer vertical gap, and moves in and out from the right. At desktop/tablet size round only the two exposed left corners; at narrow widths the drawer fills the viewport. Header identity is brief; show full name and email in Summary. Access shows memberships and team roles, not a duplicate application role. The quiet Manage roles link appears only when authorized and opens Roles for the selected user. Keep breadcrumb/filter/history behavior, focus return and click-away protection for confirmation. Don't infer authorization from a mockup.

## 5. Change status and acceptance

**Live baseline** is what has passed QA and is in the tested application. **Approved, in QA** means the change may be implemented but must not be described as live yet. **Proposal** means design review only. Keep speculative behavior and pending API work out of current screen instructions.

| Latest change | Status |
| --- | --- |
| Users toolbar radius, compact stat header, and desktop/mobile command search radius | Implemented; ownership and exact tokens remain in source |
| Full-bleed Users drawer and flat Access treatment | Implemented and checked in Chrome; Security-action redesign is separate |
| Directory presence | Verified with real Reverb in an isolated fixture; optional feature, do not treat missing observations as Offline |
| Admin factor recovery and force logout | Separate work; do not expose or label controls as available until owner/actor policy and release gates pass |

### Acceptance before merge

1. Compare **current and proposed** in a real running fixture; do not approve from source or snapshots alone. Capture desktop 1440, tablet 768 when layout changes, and mobile 390 and 320.
2. Cover light/dark, EN/ID, long names, no/one/many data, error/loading/empty states, and permission variants. Read captions and labels, and inspect at least one actual hover/press/focus state.
3. Exercise mouse, keyboard, touch, reduced motion, back navigation, safe areas, visual keyboard viewport, and focus return where relevant. A screenshot doesn't prove animation, focus or API correctness.
4. Run appropriate static checks and focused browser tests in a disposable fixture. Say whether the result is a design, an isolated implementation, on local main, or deployed. Do not imply physical-device or production testing from a browser fixture.

References: [Visual parity checklist](docs/design/visual-parity.md) · [Testing](docs/development/testing.md) · [Component audit](docs/design/shared-components-audit.md).
