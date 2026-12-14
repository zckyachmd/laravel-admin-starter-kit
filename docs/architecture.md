# Architecture

Internal admin portal first. React 19 + TypeScript + Vite + Tailwind on the frontend; Laravel 13, PHP 8.4-compatible source (tested only on the installed Mac runtime unless a matrix says otherwise), Fortify, Spatie Permission without teams and MySQL 8.4 LTS on the backend. Resolve patches and JS toolchain versions from the repository locks. Node is a build tool, not a production service.

| Location | Responsibility |
|---|---|
| api/app/Http, api/routes | Laravel-native routing, middleware, controllers, validation, policies and API Resources. Session browser JSON lives in an explicitly web-middleware /api/v1 group; never assumes stateless API routes support sessions/CSRF. |
| api/app/Models, api/database, api/tests | Eloquent state, migrations/factories/seeders and server tests. Add an Action only when it orchestrates a meaningful use case. |
| web/src/app and web/src/features | Composition/routing and feature-owned screens, adapters, copy and tests. A feature may use shared code; shared code cannot depend on any feature. |
| web/src/shared | UI, styling, locale and API client/generated contracts. No business logic or PHP imports. |
| contracts/openapi | Single API contract source; types generated into web/src/shared/api/generated. |
| docs | Developer/operator guides, ADRs, release evidence and feature scope. |

An optional public landing can be build-time React prerendered later. Public components must be renderable without browser globals or privileged state; add request-time SSR only for a real publishing/SEO requirement. This baseline serves a public-safe internal bootstrap status only, not any portal data. Sanctum, a runtime SSR service, Redis, Docker, object storage and a global client store are not added by default.
