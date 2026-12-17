# Architecture

Internal workspace first. React 19 + TypeScript + Vite + Tailwind on the frontend; Laravel 13, PHP 8.4-compatible source (tested only on the installed Mac runtime unless a matrix says otherwise), and Fortify on the backend. Docker dev uses PostgreSQL 17, while production uses an external database configured through Laravel. The stock Docker API includes PostgreSQL and MySQL drivers; the release checks record independently verified engines. The `access-admin` gate requires an enabled, setup-complete Admin with a reconciled Spatie Admin role and the required permission. The account flag alone cannot grant access. Resolve patches and JS toolchain versions from the repository locks. Node is a build tool, not a production service.

| Location | Responsibility |
|---|---|
| `api/routes/api.php`, `api/routes/web.php` | Laravel registers the `/api` prefix for API routes. Keep Portal HTML off Laravel routes; Laravel supplies the runtime manifest and scoped robots policy; `api.php` is the API entry point; split established v1 resource groups into `routes/api/v1/` with at most three nested groups. Mount each group once from the entry point. Write deeper path segments directly on the route. Browser JSON explicitly opts into `web` for cookies, sessions and CSRF; health stays stateless. |
| `api/app/Http`, `api/app/Actions` | Routes map URLs to invokable controllers (or framework controllers) and compose middleware. Keep validation in Form Requests. Use standard Laravel directories first and cohesive subfolders within them as a feature grows, e.g. `Controllers/Account` and `Requests/Account`. An Action is useful for real orchestration, not for every model call. |
| `api/app/Platform/Auth`, `api/app/Platform/Settings` | Shared authentication, access policy/catalog, and settings definitions. Mail transport configuration belongs to Platform/Mail; account and team workflows decide eligibility. Keep HTTP and console adapters, application actions, models, and providers in their Laravel directories. |
| `api/app/Models`, `api/database`, `api/tests` | Eloquent state, migrations/factories/seeders and server tests. Keep `Models/User.php` in the conventional place; group related models only when there is an actual cohesive set. Do not create empty Service, Support or repository layers. |
| `web/src/main.tsx`, `web/src/app` | Entry loads public API capabilities before creating TanStack Router with the configured portal prefix. `app` owns runtime bootstrap and workspace composition; `routes` owns the file-based route graph. Protected page metadata and the authenticated workspace outlet keep titles, breadcrumbs and access decisions consistent. |
| `web/src/routes`, `web/src/route-tree.gen.ts` | Add or rename routes in `routes`, then run the web dev server or build to regenerate the checked-in tree; do not edit the generated file. Pathless guest and workspace layouts do not change public URLs. Direct document routes must also be recognized by the Nginx and local HTTP fallbacks; leave unknown API and asset paths as real 404s. |
| `web/src/features` | Each feature owns its pages, API calls and state; user-facing copy is grouped by language and feature under `locales/`. Add `api/`, `components/`, `hooks/`, or `pages/` only where they group real files. Import public feature exports from `index.ts` where available. |
| `web/src/locales` | Supported languages, URL locale validation, and dictionaries organized as `locales/{en,id}/<feature>.ts`; feature selectors expose the matching copy to callers. Keep EN/ID copy out of components, even when used by one screen; locale selection and display formatting can stay at the UI boundary. The portal resolves explicit URL language, saved preference, then its existing fallback; dictionaries do not own session or error logic. |
| `web/tests` | Frontend Vitest specs mirror source boundaries; keep multi-feature checks under `integration/`. Cross-app Playwright checks also live here, split into `contract/` and `e2e/` and excluded from Vitest. |
| `web/src/layouts`, `web/src/components/ui`, `web/src/styles` | Layouts handle shared page structure and navigation; UI primitives and styling stay independent of feature business logic. Dashboard content remains in its feature. Keep shadcn primitives in `components/ui`; cross-feature compositions live directly in `components`. Use `PasswordInput` for password fields with the page locale and an associated label, and preserve the expected autocomplete and form name. |
| `contracts/openapi`, `web/src/lib/api` | OpenAPI is the contract source. The common API client consumes TypeScript generated into `web/src/lib/api/generated`; no PHP imports or business behavior. CSRF bootstrap and its request header belong to the API transport; sign-in and session reads remain in Auth. |
| docs | Developer/operator guides, ADRs, release evidence and feature scope. |

Workspace routes declare typed page metadata consumed by the shell. The same
visibility function controls the authenticated outlet, sidebar, and command
search; Laravel continues to enforce permissions. The Users detail pilot uses
typed destinations and route IDs without changing the public query-string
format (including existing filters, language and Back/Forward behavior).

For a clean checkout, run `npm --prefix web run build` and then
`git diff --exit-code HEAD -- web/src/route-tree.gen.ts`. When intentionally
adding a route, commit the generated tree with the source changes. Keep this a
local QA check; no GitHub Actions workflow needs to be added.

The document renders a public, system-themed startup surface before the app
bundle executes. React keeps the same progress indicator through route/session
checks, with no cached account information. The optional external typeface
does not block the first paint or cause a late fallback-font swap. The first
authorized page is immediately usable; only the slim boot line completes over
it, and dashboard cards settle without fading in from blank.

Organize Actions by responsibility, not by the entry point. `Actions/Users`
owns managed account changes for both HTTP and Artisan; `Actions/Access`
owns role mutations and `Actions/Settings` owns settings changes.
The web server serves the static React entry and hashed assets. Laravel never renders Portal pages.
HTTP adapters live in their owning module (for example `Activity`, `Audit`, `Settings`, `System`, and `Users`). The `portal.php` route file groups routes behind Portal admission without introducing an API URL prefix. Keep role and assignment adapters and their requests under `Access`.

An optional public landing can be build-time React prerendered later. Public components must be renderable without browser globals or privileged state; add request-time SSR only for a real publishing/SEO requirement. The health endpoint serves liveness only; the signed-in workspace is an internal application. Production Compose includes RustFS, while selecting the S3 disk and provisioning its private bucket are explicit operator steps. Sanctum, a runtime SSR service, Redis and a global client store are not added by default.

See [Authentication and access configuration](development/auth-configuration.md) for the boundaries between Laravel/vendor settings, app settings, validation, and catalogs.

See [ADR 0003: Code semantics and ownership](adr/0003-code-semantics-and-boundaries.md) for naming, layer ownership, and review criteria.

See [ADR 0005: Optional Teams](adr/0005-optional-teams-foundation.md) for the proposed instance/team ownership, role scoping and rollout gates.

See [ADR 0006: Portal naming](adr/0006-portal-naming.md) for module names, schema and cutover rules.

## Portal request and cache budget

In a compiled-build Chrome fixture at 390 px with an empty HTTP cache,
a signed-in Dashboard reload made nine same-origin requests: the document,
five JS/CSS assets, and three GETs. Public capabilities and the router bundle
start in parallel. The session response includes account preferences (stored per user in `user_preferences`); older
backends use a separate preferences GET. Health runs after the workspace is
visible and does not gate entry. In the same run, navigating to Users fetched
only its directory and access-request data, not startup again. This is not a
physical iPhone or a Vite development-server measurement.

See [web performance evidence](development/web-performance.md) for the Users
reconnect and cold-entry measurements.

Keep HTML, session and authorization responses, CSRF, and protected API
payloads out of persistent caches. A signed-in workspace can retain its
already-rendered view and inbox results in memory while disconnected, but it
must revalidate on reconnect and must not replay writes. Initially offline
sessions wait for connectivity instead of making an access decision. The scoped
service worker keeps one self-contained public offline page for previously
controlled browsers. It handles eligible document navigations only when the
network fails, not actual HTTP errors. It never stores app documents, API data,
or queued writes. Push permission is independent of offline availability.
The public screen uses only local display preferences. On an online or visible
resume event it checks the public health endpoint without credentials and
reopens the original navigation only after a valid response; no background
polling or mutation replay is used. Automatic navigation is attempted once per
tab until the normal application starts successfully, so even a long failed
reload cannot loop.

Use a compiled build for Wi-Fi preview performance checks. Production Nginx
makes content-hashed static builds immutable for one year; it does not extend
the lifetime of HTML, API responses, manifest, service worker or unhashed
assets.

## Activity and analytics

Activity is a bounded administrator timeline in `activity_log`. Per-case
Audit Trail uses `audit_log`, and technical logs stay outside both tables. The [Portal Analytics implementation plan](development/portal-analytics-plan.md)
defines an opt-in aggregate pipeline; the analytics runtime and dashboard are not installed.
