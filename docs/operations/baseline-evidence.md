# Baseline evidence · 2026-12-14

Mac local PHP 8.6.0, Composer 2.11.3, Node 26.13.1/npm 11.20.0. Composer resolves against PHP 8.4 for compatibility; an actual PHP 8.4 runtime still needs CI evidence.

- Laravel 13.46.0, Fortify 1.45.0, Spatie Permission 8.6.1, Larastan 3.16.0 in the Composer lock.
- React 19.3.1, React Router 8.5.4, Vite 8.4.3, Tailwind 4.3.5, Vitest 5.1.2 and TypeScript 5.9.3 in the npm lock. TypeScript 7.0.2 was refused because OpenAPI TypeScript 7.13.0 declares TypeScript 5.x support. No forced dependencies or prereleases.
- Pass: new SQLite file migrations, Composer strict validation and platform requirements, PHPUnit 5 tests / 18 assertions, Pint and Larastan. npm OpenAPI drift check, typecheck, two Vitest tests, production build.
- Pass: loopback HTTP /, /up, hashed JS and /api/v1/health; an unknown API path returned 404. Inspection verified default seeding creates no accounts and auth mutation routes are not exposed.
- Composer audit: no advisories reported. npm audit: no vulnerabilities reported. This is scoped to resolved locks, not an application security assessment.
- Bundle probe: initial JS about 102.06 kB gzip with React Router included, CSS 1.98 kB gzip. The previous project's 50 kB JS goal is not met by this baseline; determine the new project release budget with measurements and owner review rather than quietly raising a target.
- Not run: actual PHP 8.4, MySQL 8.4 concurrency, production deployment, SSR, end-to-end auth, UI accessibility matrix. No background preview service is kept running.

## Node security patch · 2026-12-14

The initial run above used Node 26.13.1. The project now pins 26.15.0, which includes the December Node.js security fixes. Contract check, typecheck, web tests and build passed on the updated Mac runtime. See https://nodejs.org/en/blog/vulnerability/december-2026-security-releases.
