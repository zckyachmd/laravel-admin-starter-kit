# Admin UI refinement handoff

**Status:** visual parity direction approved on 14 December 2026; not implemented. Keep the former Laravel Web Starter Kit as the visual reference. See [the visual baseline](visual-parity.md). Use feature-level review before implementing intentional departures. Do not replace validated identity behavior or add visual placeholders for unfinished functionality.

## Shared shadcn/ui foundation

Use shadcn/ui primitives as the shared React foundation under `web/src/components/ui`: buttons, inputs, selects, checkboxes, dialogs, menu, table, badges and navigation primitives. Adjust their styles centrally to the legacy reference with semantic CSS tokens for color, typography, density, radius and spacing. Keep page-specific composition inside its feature. Do not import a new template wholesale or duplicate primitive styling per page; prefer accessible variants and explicit interaction states.

Aim for 1:1 visual and interaction parity before proposing broader redesign. Document and compare intentional departures, such as compact mobile rows or regrouping account settings, rather than shipping them implicitly.

### Recoloring acceptance

Map brand/reference values to semantic tokens such as `primary`, `primary-foreground`, `background`, `border`, and `destructive`. Recolor the app by changing the theme palette in one place; components and feature files must not change. Keep destructive/success/notice colors independent of branding. Verify readable foregrounds and focus/error states for the default palette and a second accent in light and dark.

## Implementation sequence

1. Define shared typography and interaction states: Plus Jakarta Sans, semantic neutral surfaces, control/overlay/panel radii 12/16/20, accessible focus and 44 px touch targets. Keep light and dark interchangeable.
2. Restore the login frame: predictable topbar and footer, desktop intro plus form, one form column on narrow layouts. Do not expose reset, MFA, or passkeys before the respective workflows ship.
3. Restore the familiar sidebar/topbar in the authenticated workspace, with the same mobile menu rather than accumulating shortcuts. Keep the dashboard focused on available tasks; no fabricated metrics.
4. Give account settings one home: Profile, Security, and Sessions. Preserve read-only email, safe re-login after password change, current-session protection, and app confirmation for the other-session action.
5. Keep the user directory aligned with existing filter and table patterns. On phones show name and email together, with access type and status readable without breaking a word such as “Anggota”. Preserve route filters on reload/back and omit actions not yet implemented.

## Review gates

Compare actual old/new captures for equivalent theme, language, viewport and state. Check desktop, 390 px phone, and narrow 320 px overflow; use EN/ID and light/dark. Test loading, empty, validation, no-permission, expired and success states as applicable. Regress real login, profile save, password rotation, independent session revocation and directory filters. Verify focus order, focus restoration and readable controls; do not mark a screen approved on screenshots alone.
