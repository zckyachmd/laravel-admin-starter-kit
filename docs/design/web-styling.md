# Web styling and copy ownership

## CSS

- **`web/src/styles/app.css`** is the entry stylesheet. It imports Tailwind, the shared theme and the existing shared form primitives. Keep only document-wide defaults, focus, shared app marks and viewport/safe-area rules here. Do not add a feature layout or a component state.
- **`web/src/styles/theme.css`** owns semantic palette values, typography defaults and shared shadows. Use roles such as `--panel`, `--line`, `--muted` and `--danger-action` in components. Add a named token when a real role needs distinct values. Keep one-off spacing local; do not turn every number into a token.
- **`web/src/styles/theme-transition.css`** owns only the document-level light/dark animation. The TypeScript helper in `lib/` handles transition orchestration, not CSS ownership. Keep motion opt-out intact.
- **`components/ui/`** owns shadcn/ui primitives and any stylesheet needed by a primitive, for example `alert.css` and `dialog.css`. Prefer the shared component API over restyling or recreating an equivalent inside a page.
- **`features/<feature>/` and `layouts/`** own styles for their screens and components. Import them from the owner. Use Tailwind for simple local structure; use a named stylesheet for repeated states, responsive layout or animation. No new global feature rules in `app.css`. Name new files for the job they do: `account-menu.css`, `team-switcher.css`, `auth-shell.css`. Reserve `Portal` for the actual app shell/entry, not as a generic prefix. Avoid bulk renames of existing stable selectors without a related change.

Write new CSS using one declaration per line, two-space indentation, and logical sizes/edges where they matter. Keep base layout before interactive states, then responsive and motion adjustments. Do not rely on import order to override unrelated components. Palette literals belong in `theme.css`; third-party brand assets and intrinsic contrast requirements (for example a scannable black-on-white QR) are explicit exceptions. Check visible focus and text contrast in both themes. For overlays, cap width and height to the viewport and let long text truncate with the full identity still present in the DOM.

## Locales

Keep English and Indonesian together **by feature or workflow**, accessed via `featureCopy[locale]`. Feature copy belongs in `web/src/locales/`, not hardcoded in JSX. Use the same key and interpolation shapes for both languages. The locale contract test inspects each exported `*Copy` dictionary for EN/ID key parity, including nested keys.

If one feature starts mixing several unrelated workflows, split by workflow first, keeping EN/ID side by side. If the dictionaries become large across languages or need separate translators, move them to `locales/<feature>/{en,id}.ts` and keep the existing `featureCopy[locale]` export in that folder's `index.ts`. This is a local refactor, not a change to the component API.

## File and folder naming

Use `kebab-case` file names, PascalCase React component and type exports, and `.tsx` only when a file renders JSX. Route screens belong under `pages/` when the feature actually has pages; local components, hooks and transport stay under their feature. Use `use-*.ts` / `use-*.tsx` for hooks and `*-api.ts` for request modules. Start flat for small features; introduce a subfolder only when there are several things it owns. Keep shared primitives in `components/ui/`; place shell-specific concerns by the shell instead of accumulating unrelated files in `components/` or `lib/`.

Only stable deployment assets go in `public/`. This includes the PWA manifest, push service worker, and published installation icons. Their paths, manifest references, worker scope and deployment allowlist must be changed together, so don't rename them for style cleanup. Import app-only graphics from `src/` so Vite can fingerprint them; keep design source artwork outside the set copied to public delivery. Never place secrets, internal fixtures, or development exports in `public/`.
