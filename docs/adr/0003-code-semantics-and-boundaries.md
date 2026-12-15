# ADR 0003: Code semantics and ownership

**Status:** Records the current architecture. The findings describe the reviewed revision; individual follow-ups may land separately and require their own evidence. They do not authorize a new architecture or change runtime
behavior. **Reviewed revision:** `bb8a9f5`. **Date:** 2026-12-15.

## Context

This is a greenfield Laravel Portal starter kit, with a React/TypeScript client
and one deployment. A developer should be able to locate a rule or side effect
by its name and owner, without learning a private framework. Small helpers are
welcome when they name a real concept; file count and line count are not gates.

## Decisions

| Boundary | Convention |
|---|---|
| Laravel HTTP | Routes declare URL, middleware and handler. A Form Request validates input; shared input rules live in `app/Rules`. Controllers handle HTTP, call the use case, and return the existing response contract. A simple read does not need an Action or Resource by default. |
| Laravel use case | Name an Action by intent: verb + object, e.g. `ChangePassword`. Keep a write's transaction, concurrency checks and audit together. Route policies are not a replacement for checks that must hold inside the transaction. Do not introduce a generic Service, Repository, or DTO per controller. |
| Access and settings | Spatie remains authoritative for permissions; the Portal admission gate applies the additional account and scope rules. Use named policy decisions and fail closed. Catalog files hold declarative data; synchronization performs writes. A catalog being present is not proof an operator can enter. |
| Command | The command class names the workflow; Artisan command names stay stable. Prompting and exit codes belong to the command. It invokes the same named use case used by other entry points where the behavior is the same. |
| Client | `app/` owns router/workspace composition; each `features/<name>/` owns its pages, use-case UI and endpoint adapters. Keep shared transport primitives in `lib/api/`, UI primitives independent of features, and reusable copy in `locales/`. No blanket requirement for an `index.ts`, store or hook where there is no real boundary. |
| Contract and names | Types are generated from OpenAPI. Do not duplicate response types or use “Auth”, “Account”, or “Portal” interchangeably: auth proves identity/session, account is a user's own profile/security, users is operator-managed accounts, and portal is the workspace. Errors and booleans should describe what they mean, not the feature that first introduced them. |

Example path for a new transactional account write:

`routes/api/v1/account.php → V1 Form Request → V1 Controller → Account Action`
`→ OpenAPI → generated types → feature API adapter → form/page`

Use `ChangeAccountPassword` / `ChangePassword` as the backend example. The
server remains authoritative for authorization and side effects.

## Checked exceptions and proposed corrections

1. **Transport and identity are conflated.** `web/src/features/auth/api/auth-api.ts`
   exports `IdentityError`, but the directory, CSV imports, and role adapters
   also use it for HTTP failures. The import preview even uses the same type for
   an unexpected response body with HTTP 200. Move common failure representation
   to `lib/api`: distinguish an unsuccessful HTTP response from an invalid
   success payload. Retain feature-specific error semantics only where the UI
   acts on them. Common CSRF mechanics can live in the client layer; reading
   session and deciding when to exit the workspace remain auth policy. Do not
   transparently replay a write after failure.
2. **Profile write is the wrong layer's responsibility.**
   `UpdateAccountProfile` currently owns the transaction, audit and persistence.
   Move that cohesive operation into an Account Action, using the existing
   password-change shape. Preserve the locked authorization check, same
   connection/transaction, no-op when the name is unchanged, and response shape.
3. **Command name does not describe the command.**
   `Console/Commands/Users/CreateUser.php` implements `user:manage` workflows
   for create, assign role and reset 2FA. Prefer `ManageUsers` while keeping
   one CLI entry point and preserving its proof requirements, output and options.
4. **A class name can hide an unsafe split in ownership.**
   `PortalPermissions` mixes effective admission reads, validation of a grant,
   and persistence via `syncAccountAccess`. Do not add a parallel permission
   system or rename it mechanically. First document the readiness/admission
   invariant and cover it on disposable MySQL. Move only proven write
   orchestration if that makes one clear authoritative path.
5. **Feature page and copy drift.** `UsersDirectory` owns query navigation,
   rendering, user actions, feedback and EN/ID copy. Keep query/route composition
   in the page; extract the independent table/action UI and feature dictionary
   where it aids testing. Keep search and filters stable in the URL.

## Merge checklist for these corrections

- Link the decision or finding in the PR. State what is preserved and attach a
  regression test when responsibilities move. Do not treat a rename as a bug fix.
- Verify API paths/names, status codes, serialized fields and generated contract
  are unchanged unless the PR explicitly approves a contract change.
- Verify authorization, CSRF, atomic writes, idempotency and audit evidence did
  not weaken. For access changes, cover authorized, denied and revoked cases;
  check effective Admin access before declaring upgrades complete.
- Verify web typecheck/lint, focused tests mirrored under `web/tests/`, and
  affected browser workflows. Use `api/tests/Feature/Api/V1/` for endpoint
  behavior and `web/tests/{contract,e2e}/` for HTTP contract and browser journeys.
- Separate the semantic/DX refactor from functional fixes and the release gate.
  No new abstraction without a real second consumer or a clearly different
  responsibility. A reviewer should be able to follow one request from entry
  point to effect and find its tests from the feature name.

## Alternatives not selected

A wholesale Clean Architecture/DDD rewrite, a framework-wide repository layer,
and broader folders with no current owner add navigation without solving the
observed problems. Keeping every concern in a page or controller also fails
once transaction rules, auditing or UI workflows become independent.

## First corrective slice

The profile write now delegates to `SaveAccountProfile`. Portal profile requests
send the displayed account as a consistency check, not as a write target.
Existing clients can omit it; the server still derives the target from its own
authenticated session. Other account mutations are not covered by that check.
The management command class is now `Console/Commands/ManageUsers.php`; Artisan still exposes
`user:manage`. A separate DX slice moves common HTTP and invalid-payload errors into
`lib/api/errors.ts`, keeps access denial in Auth, and separates directory copy,
results and export from the page. This does not change the public API.
