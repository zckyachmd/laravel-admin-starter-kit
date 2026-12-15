# Project workflow

1. Start at README.md, docs/architecture.md and docs/adr/0001-greenfield-portal-first.md.
2. Read docs/features/scope.md and docs/development/feature-playbook.md before editing; use the ownership table. Do not import old starter-kit implementation, data, env files or credentials. No in-place rewriting.
3. Propose API and auth changes in contracts/openapi; generate TypeScript, do not hand-edit generated output. Use native Laravel classes and bounded features in web/src/features. Do not add architectural layers or dependencies without a concrete use case and review.
4. Backend owns authorization, CSRF, validation, data, auditing and side effects. A frontend guard is never proof of permission. Keep logs and test fixtures free of real identifiers and secrets.
5. Each task must carry focused tests, user-facing EN/ID copy where applicable, and a docs change where behavior shifts. Test only disposable data. Report exact commands, actual outcomes, limitations, and the commit reviewed.
6. Use Laravel’s native `routes/api.php` and `routes/web.php`; keep route handlers in controllers, group related classes inside native directories, and avoid empty layers. For React, co-locate feature components and APIs in source, keep frontend Vitest and Playwright tests in `web/tests/` (Playwright in `contract/` and `e2e/`), and keep app entry/composition thin.
7. Use a separate worktree for parallel changes. Never edit or launch the old repo, use production, push, publish, open a PR or merge without direction. Request review before touching shared gates, contracts or identity boundaries.

For UI work, the prior product is the design reference. Read docs/design/visual-parity.md and prove parity before proposing a redesign.
