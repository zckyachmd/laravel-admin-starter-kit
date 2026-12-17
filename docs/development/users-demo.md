# Users demo fixtures (local QA only)

Install the starter first with Teams enabled. Seed only into a disposable, local
database. Use `app:install --demo` to seed fixtures after initial installation,
or run `DemoSeeder` directly for an installed app. A normal install never
creates fixtures, and plain `php artisan db:seed` runs only the permission catalog.
The demo seeder leaves any previously installed sample account untouched.

```sh
cd api
php artisan db:seed --class=DemoSeeder
```

For the standard Docker development stack:

```sh
docker compose --env-file .env.compose.dev -p starter-dev -f compose.yaml -f compose.dev.yaml \
  exec api php artisan db:seed --class=DemoSeeder
```

The command requires a local/testing console, a loopback `APP_URL`, and SQLite
or a locally configured database (including the standard development Compose
PostgreSQL service). **Do not run it on a shared preview, open a tunnel to a
seeded stack, bind the app externally, or reuse the seeded database in a
public environment.** A reverse proxy can rewrite external traffic to a
local origin; the seeder's configuration checks cannot detect such a tunnel.
Discard the seeded development database before sharing a preview.

All fixture passwords are literally `password`. They have no platform
roles or administrative permissions.

| Fixture email | Expected behavior |
| --- | --- |
| `nadia@users-demo.example.test` | Can sign in; two fixture teams, multiple scoped roles in Demo Operasional. |
| `rafi@users-demo.example.test` | Can sign in; unverified email, Demo Operasional and the default team. |
| `long-name@users-demo.example.test` | Can sign in; long display name, Demo Dukungan & Layanan Internal. |
| `without-team@users-demo.example.test` | Valid credentials, but the normal Portal access gate denies access. |
| `disabled@users-demo.example.test` | Visible as disabled in Users; cannot sign in. |
| `alya-access@users-demo.example.test` | Can sign in; the role named `demo-contributor` gives Portal and own-account access in Demo Editorial, but only Portal access in Demo Proyek. |
| `bima-access@users-demo.example.test` | Belongs to Demo Proyek without a role; normal Portal access is denied. |

Only the synthetic accounts get memberships. One fixture-only role in
the default team lets its authorized administrator see Rafi's team role in
Users. Other fixture teams remain subject to normal team visibility. The only grants are existing catalog capabilities for Portal access and
management of the holder’s own account; there are no demo-only permissions. The extra demo reviewer role has no permissions.

“Verified” fixtures prepopulate mock email state; there is no mail send,
passkey, 2FA setup, or simulated audit history. To test activity history,
perform the normal account status actions on a disposable fixture as an
authorized administrator and enter a QA reason.

Rerunning does not reset passwords, reassign roles, or replace existing
records. The newer Editorial/Proyek cohort is additive to existing fixtures. It adds history only for eligible demo accounts without any prior history. A partially occupied namespace is refused.
If a fixture has changed, use a fresh local demo database rather than
expecting the seeder to overwrite it.

### Synthetic status history

The same `DemoSeeder` command adds labeled system QA examples to eligible
fixture accounts' History tabs, never impersonates an operator, and
does not change real account status, credentials, or sessions. Accounts
with any prior status history are skipped. Running the command again adds
nothing. These demo events are not part of the production audit log view.
