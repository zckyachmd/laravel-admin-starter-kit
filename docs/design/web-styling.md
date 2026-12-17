# Web styling and copy ownership

## Choose shadcn/ui first

Check the [official shadcn/ui component and recipe catalog](https://ui.shadcn.com/docs/components)
before building a new shared UI pattern. Reuse the local primitive or adapt the official
recipe to our tokens, accessibility and design. Extend it only where the product needs
different behavior; do not ship a parallel replacement or copy a large demo unchanged.
The [Data Table recipe](https://ui.shadcn.com/docs/components/radix/data-table) supplies
the Table atoms and TanStack row model. Directory filtering, sorting and pagination stay
on the API and are not repeated in the browser.

## CSS

- **`web/src/styles/app.css`** is the entry stylesheet. It imports Tailwind, the shared theme and the existing shared form primitives. Keep only document-wide defaults, focus, shared app marks and viewport/safe-area rules here. Do not add a feature layout or a component state.
- **`web/src/styles/theme.css`** owns semantic palette values, typography defaults and shared shadows. Use roles such as `--panel`, `--line`, `--muted` and `--danger-action` in components. Add a named token when a real role needs distinct values. Keep one-off spacing local; do not turn every number into a token.
- **`web/src/styles/theme-transition.css`** owns only the document-level light/dark animation. The client entry (`main.tsx`) loads it once alongside `app.css`. The TypeScript helper in `lib/` handles transition orchestration and does not import CSS. Keep motion opt-out intact.
- **`components/ui/`** owns shadcn/ui primitives and any stylesheet needed by a primitive, for example `alert.css` and `dialog.css`. Prefer the shared component API over restyling or recreating an equivalent inside a page.
- **`features/<feature>/` and `layouts/`** own styles for their screens and components. Import them from the owner. Use Tailwind for simple local structure; use a named stylesheet for repeated states, responsive layout or animation. No new global feature rules in `app.css`. Name new files for the job they do: `account-menu.css`, `team-switcher.css`, `auth-shell.css`. Reserve `Portal` for the actual app shell/entry, not as a generic prefix. Avoid bulk renames of existing stable selectors without a related change.

Keep a stylesheet with the component or layout that owns the markup. A second state, breakpoint, or subcomponent does not need a separate CSS file if it belongs to the same owner. Split when independent owners would otherwise have to import unrelated rules. The owner imports its base CSS once; consumers may add narrowly scoped overrides next to their own code. Do not hoist lazy route CSS into the client entry or import feature CSS through `lib/`.

Write new CSS using one declaration per line, two-space indentation, and logical sizes/edges where they matter. Keep base layout before interactive states, then responsive and motion adjustments. Do not rely on import order to override unrelated components. Palette literals belong in `theme.css`; third-party brand assets and intrinsic contrast requirements (for example a scannable black-on-white QR) are explicit exceptions. Check visible focus and text contrast in both themes. For overlays, cap width and height to the viewport and let long text truncate with the full identity still present in the DOM.

## Locales

Keep translations under `web/src/locales/en/<feature>.ts` and
`web/src/locales/id/<feature>.ts`. Match feature files, export names, nested
keys and interpolation shapes across languages. Keep feature copy out of JSX.
If one production component uses a dictionary, import both languages there
and select using its locale. If multiple components use the same dictionary,
use a thin `locales/<feature>.ts` selector. Neither approach loads translations
over the network. The locale contract checks parity and shared selector wiring.
Split a dictionary by workflow before it becomes a broad catch-all.

## File and folder naming

Use `kebab-case` file names, PascalCase React component and type exports, and `.tsx` only when a file renders JSX. Route screens belong under `pages/` when the feature actually has pages; local components, hooks and transport stay under their feature. Use `use-*.ts` / `use-*.tsx` for hooks and `*-api.ts` for request modules. Start flat for small features; introduce a subfolder only when there are several things it owns. Keep shared primitives in `components/ui/`; place shell-specific concerns by the shell instead of accumulating unrelated files in `components/` or `lib/`.

Only stable deployment assets go in `public/`. This includes the PWA manifest, push service worker, and published installation icons. Their paths, manifest references, worker scope and deployment allowlist must be changed together, so don't rename them for style cleanup. Import app-only graphics from `src/` so Vite can fingerprint them; keep design source artwork outside the set copied to public delivery. Never place secrets, internal fixtures, or development exports in `public/`.
