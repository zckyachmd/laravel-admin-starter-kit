# Workspace navigation candidate

The legacy sidebar's Workspace and Administration hierarchy takes precedence over a redesign. Only Dashboard and Users are live here. The candidate groups these existing destinations, marks the active link, shows the current location, and provides a skip link. On narrow screens a native, keyboard-operable disclosure replaces the always-visible link row. Escape closes it and returns focus to its summary; selecting a destination closes it and moves focus to content. No inactive admin pages, drawer simulation, extra routes, or permission changes are included.

Check the live dashboard and user directory at desktop and 320/390 px, including opening with the keyboard, selecting a destination, Escape, EN/ID, and the active location in light and dark. This candidate does not implement the legacy desktop collapse control or account topbar menu.

## Isolated Mac verification

At `0f37aa4`, six focused workspace tests, TypeScript and the production asset build passed. The same-origin Laravel preview used SQLite and one throwaway administrator. Live browser review verified sign-in and sign-out; grouped dark-mode desktop navigation at 1280 px; and at 390 px with Indonesian selected, opening Menu, Escape returning focus to Menu, and opening the user directory closing Menu and focusing the main content. The preview and test data were removed after review.

Full old/new comparison at the same viewports, light mode, and the narrow 320 px workspace check remain open.

## Navigation increment on the CSV baseline

Cherry-picked the navigation-only change onto `96d958e`. All 115 web tests, TypeScript, the production build, and diff checks passed. The existing live desktop/mobile keyboard and navigation acceptance applies to the same navigation code; the integrated branch also exercised the light portal. Release this isolated accessibility and navigation increment independently from login. This is not a sign-off on full legacy visual parity or unrelated authentication work.
