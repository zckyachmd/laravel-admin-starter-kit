# Portal web client

The frontend is a React/TypeScript application served by Laravel, not a separate runtime service.

| Path | Purpose |
|---|---|
| `src/main.tsx` | Mount React and load global styles. |
| `src/app/` | Compose the router and the dashboard, directory, and diagnostics pages; derive portal URLs from the server-provided prefix. |
| `src/layouts/PortalLayout.tsx` | Reusable authenticated shell: navigation, account and sign-out chrome, mobile menu, breadcrumbs and landmarks. Feature content is passed as children. |
| `src/features/` | Keep each feature's API calls, UI, copy, hooks and tests together. For example, `users/` uses `api/`, `components/` and `pages/`; `account/` adds a `hooks/` only because it owns preference state. Small features can stay flat. |
| `src/components/ui/`, `src/styles/` | Common UI primitives and global styles. Put reused feature-independent composites in `components/shared/` only when one exists. |
| `src/lib/api/` | The common fetch client and types generated from `../contracts/openapi/v1.yaml`. Feature-specific calls stay in their features. |

Keep tests next to the files they exercise. Import a feature's public interface through its `index.ts` where available; do not import business logic into global UI primitives, the layout, or the API transport. Do not add empty layers for hooks, types, or services. The Laravel routes remain authoritative; React handles navigation inside the client.

From `web/`: `npm run api:generate` refreshes `src/lib/api/generated`. Check drift with `npm run api:check`, types with `npm run typecheck`, tests with `npm test`, and production assets with `npm run build`.
