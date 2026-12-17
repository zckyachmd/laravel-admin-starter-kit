# Portal web client

The frontend is a static React/TypeScript application deployed on the same origin as the Laravel API.

| Path | Purpose |
|---|---|
| `src/main.tsx`, `src/app/` | Start the client, load public capabilities, configure the runtime portal prefix, and compose the authenticated workspace. |
| `src/routes/` | TanStack file-based URL definitions, guest and workspace layouts, and route-specific parameters. `_guest` and `_workspace` are pathless. The generated route tree is committed for type checks; regenerate it with Vite instead of editing it. |
| `src/app/workspace-routes.tsx`, `workspace-navigation.tsx` | Connect the routes to feature pages and their localized metadata; build sidebar and command entries from the shared workspace visibility rules in `workspace-access.ts`. UI gating does not replace Laravel authorization. |
| `src/features/` | Feature page, data calls, and state. Keep small features flat; add folders only when they group files with the same owner. See the [Users entry points](src/features/users/README.md). |
| `src/layouts/`, `src/components/` | Layouts own shell structure. Shared compositions live in `components/`; local shadcn primitives live in `components/ui/`. Feature-only UI stays with its feature. |
| `src/locales/`, `src/styles/` | EN/ID dictionaries live in `locales/<language>/<feature>.ts`. Shared tokens live in `styles/theme.css`. Feature CSS can stay beside its owner; it is not a second theme. |
| `src/lib/api/`, `src/lib/realtime/` | Shared API transport, generated OpenAPI types, and WebSocket transport. Business behavior belongs to the feature that calls them. |

### Where to start a change

- **Routed page:** start in `src/routes/`, then follow the page composition to its feature. For an actual URL addition or rename, check `src/app/portal-paths.ts`, cold document routing in [Nginx](../docker/nginx/portal-routes.conf) and the [local HTTP fixture](../scripts/local-http-router.php), the service worker document rules, and navigation entries when applicable. Test direct navigation and reload at the root and with a configured prefix; an unknown document or API route should still return 404.
- **Server data:** start with the [OpenAPI contract](../contracts/openapi/v1.yaml), then the feature API module and query hook. Preserve account/team query scope and do not put server data in an unrelated UI store. Keep Activity (timeline) and Audit Trail (case evidence) separate. Use the URL for navigable state and local hooks for transient UI state; do not put a second copy of server data in Context or a global store.
- **Look, copy, or behavior:** start with [Control Room](../DESIGN.md). Edit the owning feature first; reuse the existing UI primitive or shared composite. Keep loading, read-only, empty, denied, and error states distinct.
- **Tests:** put Vitest tests under `web/tests/` near the matching source area. Playwright contract and browser scenarios use the separate `contract/` and `e2e/` runners. Use a disposable checkout for cross-app fixtures.

Cross-feature imports should use an existing public feature entry point where possible. Do not add a barrel to every folder or put domain logic in the general UI layer. Laravel owns API permissions and responses; TanStack Router owns client navigation.

From `web/`: `npm run api:generate` refreshes `src/lib/api/generated`. Check drift with `npm run api:check`, types with `npm run typecheck`, tests with `npm test`, and production assets with `npm run build`. In a disposable checkout, run `npm run test:integration` for Playwright contract and Chrome checks; `npm run test:contract` and `npm run test:e2e` run the suites separately. See the [test guide](../docs/development/testing.md#cross-app-contract-and-browser-tests).

Use `npm run qa:static` for lint, types and OpenAPI drift. After building,
verify `git diff --exit-code HEAD -- web/src/route-tree.gen.ts` from the repo root
or commit the intended generated route update.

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

Run `npm run lint` for the flat ESLint configuration. It uses the recommended JavaScript and TypeScript rules and checks the Rules of Hooks and exhaustive dependencies. Generated OpenAPI types, the TanStack route tree and production assets are excluded because they are regenerated, not maintained by hand.

`components.json` and `@/*` prepare this Vite project for shadcn/ui component imports. The shared primitives are maintained as local source. Use the [web styling guide](../docs/design/web-styling.md) for token and CSS ownership.
