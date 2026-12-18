#!/usr/bin/env sh
set -eu
umask 077
root=$(CDPATH='' cd -- "$(dirname "$0")/../.." && pwd)
cd "$root"
for env_file in api/.env api/.env.local api/.env.testing; do
    if [ -e "$env_file" ] || [ -L "$env_file" ]; then
        printf 'The disposable fixture refuses %s.\n' "$env_file" >&2
        exit 1
    fi
done
: "${CROSS_APP_FIXTURE_PASSWORD:?Run via npm --prefix web run test:contract or test:e2e.}"
: "${CROSS_APP_PORT:?Start via the web Playwright configuration.}"
case "$CROSS_APP_PORT" in *[!0-9]*) exit 1 ;; esac

scratch=$(mktemp -d)
server_pid=
worker_pid=
cleanup() {
    for pid in "$server_pid" "$worker_pid"; do
        [ -z "$pid" ] || kill "$pid" 2>/dev/null || :
    done
    for pid in "$server_pid" "$worker_pid"; do
        [ -z "$pid" ] || wait "$pid" 2>/dev/null || :
    done
    rm -rf -- "$scratch"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
mkdir -p "$scratch/storage/framework/views" "$scratch/storage/logs" "$scratch/public"
sh scripts/publish-portal-assets.sh web/dist "$scratch/public/portal-assets"
touch "$scratch/database.sqlite"
unset PHP_CLI_SERVER_WORKERS

export CROSS_APP_ROOT="$root" CROSS_APP_SCRATCH="$scratch"
export APP_KEY
APP_KEY=$(php -r 'echo "base64:".base64_encode(random_bytes(32));')
export PORTAL_PREFIX="${CROSS_APP_PORTAL_PREFIX:-}"
case "$PORTAL_PREFIX" in
    api|up|portal-assets|[!a-z]*|*[!a-z0-9-]*) exit 1 ;;
esac
export APP_NAME="${APP_NAME:-Laravel Portal Starter Kit}"
export APP_ENV=local APP_DEBUG=false APP_URL="http://127.0.0.1:$CROSS_APP_PORT"
export APP_VERSION=1.2.3-qa.1
export DB_QUEUE_CONNECTION=sqlite DB_QUEUE_TABLE=jobs
export WEB_PUSH_ENABLED=false PORTAL_REALTIME_ENABLED=false
export DB_CONNECTION=sqlite DB_DATABASE="$scratch/database.sqlite" DB_URL=
export SESSION_DRIVER=database SESSION_CONNECTION=sqlite SESSION_ENCRYPT=true SESSION_SECURE_COOKIE=false SESSION_EXPIRE_ON_CLOSE=false
export CACHE_STORE=array QUEUE_CONNECTION=sync MAIL_MAILER=array LOG_CHANNEL='"null"'
export LARAVEL_STORAGE_PATH="$scratch/storage" APP_CONFIG_CACHE="$scratch/config.php" APP_ROUTES_CACHE="$scratch/routes.php"
export APP_PACKAGES_CACHE="$scratch/packages.php" APP_SERVICES_CACHE="$scratch/services.php" APP_EVENTS_CACHE="$scratch/events.php"
export AUTH_TOTP_ENABLED=false
export AUTH_PASSKEY_ENABLED=false
if [ "${CROSS_APP_PASSKEY_TOTP:-false}" = true ]; then
    export APP_URL="http://localhost:$CROSS_APP_PORT" CACHE_STORE=database
    export AUTH_TOTP_ENABLED=true AUTH_PASSKEY_ENABLED=true AUTH_PASSKEY_USER_HANDLE_SECRET
    AUTH_PASSKEY_USER_HANDLE_SECRET=$(php -r 'echo bin2hex(random_bytes(32));')
fi
export TEAM_INVITATIONS_LOCAL_PREVIEW=false ACCOUNT_PASSWORD_RECOVERY_ENABLED=false
export USER_FACTOR_RECOVERY_ENABLED=false
if [ "${CROSS_APP_TEAM_WORKSPACE:-false}" = true ]; then
    export TEAM_WORKSPACE_ENABLED=true
fi
if [ "${CROSS_APP_USER_FACTOR_RECOVERY:-false}" = true ]; then
    [ "${CROSS_APP_PASSKEY_TOTP:-false}" = true ] || exit 1
    export USER_FACTOR_RECOVERY_ENABLED=true TEAM_WORKSPACE_ENABLED=true
fi

(
    cd api
    # Write a one-run cached configuration, before routes or migrations are loaded by any serving process.
    php -r '
        require "vendor/autoload.php";
        $app = require "bootstrap/app.php";
        $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
        $scratch = getenv("CROSS_APP_SCRATCH");
        if (!app()->environment("local") || config("database.default") !== "sqlite"
            || config("database.connections.sqlite.database") !== $scratch."/database.sqlite"
            || config("queue.connections.database.connection") !== "sqlite"
            || config("queue.connections.database.table") !== "jobs"
            || $app->getCachedConfigPath() !== $scratch."/config.php"
            || config("permission.teams") !== true) {
            exit(1);
        }
        $settings = config()->all();
        $settings["auth"]["access"]["role_definitions_allowed"] = true;
        $settings["auth"]["access"]["role_assignments_allowed"] = true;
        if (getenv("CROSS_APP_DIRECTORY_EXPORT") === "true") {
            // Creation queues database jobs only; this fixture worker consumes notifications, not exports.
            $settings["filesystems"]["disks"]["s3"] = [
                "driver" => "s3", "bucket" => "fixture-not-for-upload", "key" => "fixture-only",
                "secret" => "fixture-only", "region" => "us-east-1", "endpoint" => "http://127.0.0.1:1",
            ];
        }
        exit(file_put_contents($app->getCachedConfigPath(), "<?php return ".var_export($settings, true).";") === false ? 1 : 0);
    '
    chmod 400 "$APP_CONFIG_CACHE"
    php artisan migrate --force --no-interaction
    php -r '
        require "vendor/autoload.php";
        $app = require "bootstrap/app.php";
        $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
        if (!app()->environment("local") || config("database.default") !== "sqlite"
            || config("database.connections.sqlite.database") !== getenv("CROSS_APP_SCRATCH")."/database.sqlite") {
            exit(1);
        }
        $admin = new App\Models\User([
            "name" => "Browser Fixture Admin",
            "email" => "browser-fixture@example.test",
            "password" => getenv("CROSS_APP_FIXTURE_PASSWORD"),
        ]);
        $admin->is_admin = true;
        if (!$admin->save()) exit(1);
        $secondAdmin = new App\Models\User([
            "name" => "Second Browser Admin",
            "email" => "second-browser-fixture@example.test",
            "password" => getenv("CROSS_APP_FIXTURE_PASSWORD"),
        ]);
        $secondAdmin->is_admin = true;
        if (!$secondAdmin->save()) exit(1);
        $activityAdmin = new App\Models\User([
            "name" => "Activity Browser Admin",
            "email" => "activity-browser-fixture@example.test",
            "password" => getenv("CROSS_APP_FIXTURE_PASSWORD"),
        ]);
        $activityAdmin->is_admin = true;
        if (!$activityAdmin->save()) exit(1);
        $member = new App\Models\User([
            "name" => "Browser Fixture Member",
            "email" => "browser-member@example.test",
            "password" => getenv("CROSS_APP_FIXTURE_PASSWORD"),
        ]);
        if (!$member->save()) exit(1);
        App\Platform\Installation\InstallationState::create(true);
        app(Database\Seeders\PermissionCatalogSeeder::class)->run();
        if (getenv("CROSS_APP_TEAM_WORKSPACE") === "true") {
            $admin->forceFill(["email_verified_at" => now()])->saveOrFail();
            $team = App\Models\Team::query()->where("slug", "default")->firstOrFail();
            $other = new App\Models\Team;
            $other->name = "Other Fixture Team";
            $other->slug = "other-fixture-team";
            $other->saveOrFail();
            $role = Spatie\Permission\Models\Role::query()->create(["team_id" => $team->id, "guard_name" => "web", "name" => "fixture-roster-reader"]);
            $role->givePermissionTo(["portal.access", "account.manage-own", "users.read"]);
            $team->members()->syncWithoutDetaching([$member->id]);
            Illuminate\Support\Facades\DB::table("model_has_roles")->insert([
                "team_id" => $team->id, "role_id" => $role->id, "model_type" => $member->getMorphClass(), "model_id" => $member->id,
            ]);
        }
        if (getenv("CROSS_APP_USER_FACTOR_RECOVERY") === "true") {
            $team = Illuminate\Support\Facades\DB::table("teams")->where("slug", "default")->value("id");
            $role = Spatie\Permission\Models\Role::query()->create(["team_id" => $team, "guard_name" => "web", "name" => "fixture-holder"]);
            $role->givePermissionTo(["portal.access", "account.manage-own"]);
            Illuminate\Support\Facades\DB::table("team_memberships")->insertOrIgnore(["team_id" => $team, "user_id" => $member->id]);
            Illuminate\Support\Facades\DB::table("model_has_roles")->insert([
                "team_id" => $team, "role_id" => $role->id, "model_type" => $member->getMorphClass(), "model_id" => $member->id,
            ]);
        }
    '
)
php -d display_errors=0 -S "127.0.0.1:$CROSS_APP_PORT" -t "$scratch/public" "$root/scripts/local-http-router.php" &
server_pid=$!
(
    cd api
    exec php artisan queue:work database --queue=notifications --sleep=1 --tries=3 --no-interaction
) &
worker_pid=$!
while kill -0 "$server_pid" 2>/dev/null && kill -0 "$worker_pid" 2>/dev/null; do
    sleep 1
done
if ! kill -0 "$worker_pid" 2>/dev/null; then
    printf 'The disposable inbox worker exited unexpectedly.\n' >&2
    exit 1
fi
wait "$server_pid"
