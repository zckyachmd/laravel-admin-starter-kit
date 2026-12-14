# Backend

Use the project [README](../README.md) and [architecture](../docs/architecture.md).

## Phase 1A identity

After migrating an empty installation, run `php artisan identity:provision-first-admin`
from an interactive terminal in `api`. Supply a name and email and enter the
password twice at hidden prompts. Use a unique password of at least 16 characters
and at most 72 bytes. Setup creates one admin and records the claim in the
same transaction. Repeated runs leave the database as it is, including after
the original account is removed. An installation with existing users and no
claim requires operator review.

The same-origin browser API starts at `GET /api/v1/identity/csrf`. Keep cookies
and send the decoded `XSRF-TOKEN` cookie as `X-XSRF-TOKEN` on JSON calls to
`POST /api/v1/identity/login` and `POST /api/v1/identity/logout`. Read the latest
cookies after either mutation. Configure HTTPS and `SESSION_SECURE_COOKIE=true`
for deployments, with a host-only session cookie and SameSite Lax. The session
cookie is HttpOnly. A session expires according to the server session lifetime.

`GET /api/v1/identity/session` returns the enabled admin's ID, name, and email
only. A missing or expired session returns 401. A signed-in non-admin or an
account disabled after sign-in returns 403. Invalid and disabled sign-ins share
the same failure response. Registration, enrollment, recovery, persistent
sign-in, MFA, account administration, and the portal UI are outside this phase.

The automated suite verifies sequential retries and runs CSRF through the HTTP
kernel with real middleware and SQLite-backed sessions. Provisioning claims are
serialized by the database primary key. In a disposable SQLite smoke test, two
interactive commands reached password confirmation before either wrote to the
database. Both exited successfully and created one admin and one claim. MySQL 8.4
concurrency and browser-level behavior remain to be verified.
