# Teams directory rollout

Run the new Teams schema migration, then the existing additive access sync
(`php artisan sync:access --force` in production). Existing teams retain their
memberships and archive state and have no owner until ownership is explicitly
modeled for them. Do not infer a legacy owner from an Admin role.

`teams.create` is instance-only and available to the Super Admin by default after
the catalog sync. App Admin and other team observers may read the directory, not
create teams. The verified creator is the only initial member and receives the
team's Admin role; the existing CLI lifecycle controls remain unchanged.
