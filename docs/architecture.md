# Architecture

Internal admin portal first. React 19 + TypeScript + Vite + Tailwind on the frontend; Laravel 13, PHP 8.4-compatible source (tested only on the installed Mac runtime unless a matrix says otherwise), Fortify and MySQL 8.4 LTS on the backend. The active `access-admin` gate requires an enabled `is_admin` account. Spatie Permission is installed as a dependency only: no permission catalog, tables, or runtime role grants are wired yet. Resolve patches and JS toolchain versions from the repository locks. Node is a build tool, not a production service.

| Location | Responsibility |
|---|---|
| `api/routes/api.php`, `api/routes/web.php` | Laravel registers the `/api` prefix for API routes. Put HTML routes in `web.php`; keep API routes in `api.php`, grouped by resource and middleware, with at most three nested groups. Write deeper path segments directly on the route. Browser JSON explicitly opts into `web` for cookies, sessions and CSRF; health stays stateless. |
| `api/app/Http`, `api/app/Actions` | Routes map URLs to invokable controllers (or framework controllers) and compose middleware. Keep validation in Form Requests. Use standard Laravel directories first and cohesive subfolders within them as a feature grows, e.g. `Controllers/Account` and `Requests/Account`. An Action is useful for real orchestration, not for every model call. |
| `api/app/Models`, `api/database`, `api/tests` | Eloquent state, migrations/factories/seeders and server tests. Keep `Models/User.php` in the conventional place; group related models only when there is an actual cohesive set. Do not create empty Service, Support or repository layers. |
| `web/src/app`, `web/src/features` | `app` wires rendering and React Router. Each feature owns its UI, API calls, state, copy and nearby tests. Workspace composes screens/forms; account behavior lives in `features/account`. Keep transient state near the form; put code in shared only if reused and independent of features. |
| web/src/shared | UI, styling, locale and API client/generated contracts. No business logic or PHP imports. |
| contracts/openapi | Single API contract source; types generated into web/src/shared/api/generated. |
| docs | Developer/operator guides, ADRs, release evidence and feature scope. |

An optional public landing can be build-time React prerendered later. Public components must be renderable without browser globals or privileged state; add request-time SSR only for a real publishing/SEO requirement. The health endpoint serves liveness only; the signed-in workspace is an internal application. Sanctum, a runtime SSR service, Redis, Docker, object storage and a global client store are not added by default.
