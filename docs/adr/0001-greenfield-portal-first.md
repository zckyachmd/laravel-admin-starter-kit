# ADR 0001: Greenfield admin portal

Status: accepted direction, dependencies and runtime capabilities verified per release.

- New repo and empty database; previous project is a read-only source of behavioral evidence, not a data source or shipping dependency.
- One deploy and origin: Laravel owns server security and data; React TypeScript owns product screens and Portal URLs. The web server serves the static document and sends API requests to PHP. No Blade Portal shell, Inertia or dual renderer for product pages.
- Admin-first and internal by default. Public marketing content, if enabled later, uses build-time prerendering first. Keep renderers and loaders separable; no SSR service until evidence warrants it.
- Local probe SQLite, production and concurrency verification on MySQL 8.4. One release unit of PHP plus immutable frontend assets.
- MIT for original project code; no transfer or relicensing of code from the previous repository. Packages keep their upstream licenses.
- Improve baseline by ADR if auth boundary, host topology, public rendering, storage or compatibility promise changes. Pin reproducible dependencies, test upgrades; do not reach for newest pre-releases.
