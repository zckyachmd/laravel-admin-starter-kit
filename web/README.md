# Portal web client

The frontend is a static React/TypeScript application deployed on the same origin as the Laravel API.

| Path | Purpose |
|---|---|
| `src/main.tsx` | Mount React and load global styles. |
| `src/app/` | Compose the router and the dashboard, directory, and diagnostics pages; derive portal URLs from the server-provided prefix. |
| `src/layouts/PortalLayout.tsx` | Reusable authenticated shell: navigation, account and sign-out chrome, mobile menu, breadcrumbs and landmarks. Feature content is passed as children. |
| `src/features/` | Keep each feature's API calls, UI, copy and hooks together. For example, `users/` uses `api/`, `components/` and `pages/`; `account/` adds a `hooks/` only because it owns preference state. Small features can stay flat. |
| `src/components/ui/`, `src/styles/` | Common UI primitives and global styles. Put reused feature-independent composites in `components/shared/` only when one exists. |
| `src/lib/api/` | The common fetch client and types generated from `../contracts/openapi/v1.yaml`. Feature-specific calls stay in their features. |

Keep Vitest tests in `web/tests/`, mirroring the corresponding feature or shared UI path. `web/tests/contract/` and `web/tests/e2e/` hold cross-app Playwright checks, with a separate runner from Vitest. Import a feature's public interface through its `index.ts` where available; do not import business logic into global UI primitives, the layout, or the API transport. Do not add empty layers for hooks, types, or services. The Laravel routes remain authoritative; React handles navigation inside the client.

From `web/`: `npm run api:generate` refreshes `src/lib/api/generated`. Check drift with `npm run api:check`, types with `npm run typecheck`, tests with `npm test`, and production assets with `npm run build`. In a disposable checkout, run `npm run test:integration` for Playwright contract and Chrome checks; `npm run test:contract` and `npm run test:e2e` run the suites separately. See the [test guide](../docs/development/testing.md#cross-app-contract-and-browser-tests).

## Lint and shared UI

Run `npm run lint` for the flat ESLint configuration. It uses the recommended JavaScript and TypeScript rules and checks the Rules of Hooks and exhaustive dependencies. Generated OpenAPI types and production assets are excluded because they are regenerated, not maintained by hand. Hook compiler migration rules are not part of this baseline.

`components.json` and `@/*` prepare this Vite project for shadcn/ui component imports. The first primitive, `@/components/ui/button`, is maintained as local source and maps its variants to the existing portal CSS. Browser controls retain their native semantics. This setup does not install a shadcn CLI at runtime or modify the portal theme; review any future generated components and tokens before adding them.
