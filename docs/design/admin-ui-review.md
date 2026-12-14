# Admin UI refinement handoff

**Status:** proposed, not implemented. Keep the former Laravel Web Starter Kit as the visual reference. See [the visual baseline](visual-parity.md). Owner review precedes implementation; do not replace currently validated identity behavior or add visual placeholders for unfinished functionality.

## Implementation sequence

1. Define shared typography and interaction states: Plus Jakarta Sans, semantic neutral surfaces, control/overlay/panel radii 12/16/20, accessible focus and 44 px touch targets. Keep light and dark interchangeable.
2. Restore the login frame: predictable topbar and footer, desktop intro plus form, one form column on narrow layouts. Do not expose reset, MFA, or passkeys before the respective workflows ship.
3. Restore the familiar sidebar/topbar in the authenticated workspace, with the same mobile menu rather than accumulating shortcuts. Keep the dashboard focused on available tasks; no fabricated metrics.
4. Give account settings one home: Profile, Security, and Sessions. Preserve read-only email, safe re-login after password change, current-session protection, and app confirmation for the other-session action.
5. Keep the user directory aligned with existing filter and table patterns. On phones show name and email together, with access type and status readable without breaking a word such as “Anggota”. Preserve route filters on reload/back and omit actions not yet implemented.

## Review gates

Compare actual old/new captures for equivalent theme, language, viewport and state. Check desktop, 390 px phone, and narrow 320 px overflow; use EN/ID and light/dark. Test loading, empty, validation, no-permission, expired and success states as applicable. Regress real login, profile save, password rotation, independent session revocation and directory filters. Verify focus order, focus restoration and readable controls; do not mark a screen approved on screenshots alone.
