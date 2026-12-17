# Foundations and shell

[Return to DESIGN.md](../../../DESIGN.md). Existing product baseline; exact token values are owned by the linked styles.

## Foundations

- **Reuse before inventing.** Start with the local component, then check the official [shadcn/ui Radix catalog](https://ui.shadcn.com/docs/components). Prefer a small variant or composition over a second implementation. Preserve product behavior, focus, and accessibility when adapting a recipe. Don't overwrite local components in bulk.
- **One source per concern.** [theme.css](../../../web/src/styles/theme.css) owns semantic colors, typography, and shared shadows. Shared UI primitives live in [components/ui](../../../web/src/components/ui/); layouts and features own their local styles. See [style and locale ownership](../../../docs/design/web-styling.md) and the [shared component audit](../../../docs/design/shared-components-audit.md).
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

## Layout and navigation

| Area | Baseline |
| --- | --- |
| **Auth** | Shared auth shell for sign-in, passkey, registration and recovery. Consistent appearance/language controls. Use app branding when configured; put support contact in the shell footer and keep Back light. Keep form errors close to the field. |
| **Portal shell** | One desktop rail and one mobile navigation Sheet. Use the same logo/name/tagline across both. The team picker is separate from the system footer. Collapsed identity aligns with the navigation icon axis. |
| **Branding** | `APP_NAME` supplies the app name. Use `web/branding/logo.png` when present; fall back to the app-name initial. `VITE_BRAND_TAGLINE` is optional public, non-secret copy; unset uses the localized default. See [environment configuration](../../../docs/development/environment.md). |
| **Team scope** | In mobile navigation, switch between navigation and Choose team inside the same Sheet. Back restores focus and doesn't create another overlay. When Teams is disabled, omit the control and its space. Application-only access is a static label, not a dead button. |
| **Breadcrumb and search** | Parent breadcrumbs are links; current location is not. Dashboard is the first workspace destination when applicable. Use one command search flow on desktop and mobile, with keyboard access and no background scrolling when the overlay is open. |
| **Dashboard** | The welcome hero introduces the workspace without decorative home icons. Keep actions below in clear groups. In-session connectivity feedback uses one toast plus the service indicator, not a permanent duplicate warning banner. |
| **Account** | Keep Profile, Preferences, Security and Sessions distinct but visually consistent. Keep field editing, successful save feedback and session status separate. Security shows current factors without asking for an unnecessary extra step. |
| **Error and offline** | Use the shared error surface with app branding and a clear next action. Keep offline reload and reconnect behavior aligned with the service worker; reconnect should not unexpectedly lose the last page. |
