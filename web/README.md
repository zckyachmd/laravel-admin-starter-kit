# Portal web client

The frontend is a static React/TypeScript application deployed on the same origin as the Laravel API.

| Path | Purpose |
|---|---|
| `src/main.tsx` | Mount React and load global styles. |
| `src/app/` | Compose the router and the dashboard, directory, and diagnostics pages; derive portal URLs from the server-provided prefix. |
| `src/layouts/portal-layout.tsx` | Reusable authenticated shell: navigation, account and sign-out chrome, mobile menu, breadcrumbs and landmarks. Feature content is passed as children. |
| `src/features/` | Keep a feature’s API calls, UI, and hooks together. Keep translated copy in `src/locales/<language>/<feature>.ts`. For example, `users/` uses `api/`, `components/` and `pages/`; `account/` adds a `hooks/` only because it owns preference state. Small features can stay flat. |
| `src/components/ui/`, `src/styles/` | Common UI primitives and global styles. Put reused feature-independent composites directly in `components/`. |
| `src/lib/api/` | The common fetch client and types generated from `../contracts/openapi/v1.yaml`. Feature-specific calls stay in their features. |

Keep Vitest tests in `web/tests/`, mirroring the corresponding feature or shared UI path. `web/tests/contract/` and `web/tests/e2e/` hold cross-app Playwright checks, with a separate runner from Vitest. Import a feature's public interface through its `index.ts` where available; do not import business logic into global UI primitives, the layout, or the API transport. Do not add empty layers for hooks, types, or services. The Laravel routes remain authoritative; React handles navigation inside the client.

From `web/`: `npm run api:generate` refreshes `src/lib/api/generated`. Check drift with `npm run api:check`, types with `npm run typecheck`, tests with `npm test`, and production assets with `npm run build`. In a disposable checkout, run `npm run test:integration` for Playwright contract and Chrome checks; `npm run test:contract` and `npm run test:e2e` run the suites separately. See the [test guide](../docs/development/testing.md#cross-app-contract-and-browser-tests).

## When to split or share a file

Keep code together when it changes for the same reason: a screen's markup,
local state and styles can stay with that feature. Split at an ownership or
loading boundary, for example a routed page, a reusable command palette, or a
request contract shared by several screens. A line count alone is not a
boundary. Move a component into shared code only when multiple features need
the same behavior independent of their own data. Use names that explain the
job (`notification-menu`, `command-palette`); reserve `portal` for the
authenticated workspace or its entry boundary.

## Lint and shared UI

Run `npm run lint` for the flat ESLint configuration. It uses the recommended JavaScript and TypeScript rules and checks the Rules of Hooks and exhaustive dependencies. Generated OpenAPI types and production assets are excluded because they are regenerated, not maintained by hand.

`components.json` and `@/*` prepare this Vite project for shadcn/ui component imports. The shared primitives are maintained as local source. Use the [web styling guide](../docs/design/web-styling.md) for token and CSS ownership.
