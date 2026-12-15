#!/usr/bin/env sh
set -eu
umask 077
root=$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)
cd "$root"
for env_file in api/.env api/.env.testing; do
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
trap 'if [ -n "$server_pid" ]; then kill "$server_pid" 2>/dev/null || :; wait "$server_pid" 2>/dev/null || :; fi; rm -rf -- "$scratch"' EXIT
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
export APP_ENV=local APP_DEBUG=false APP_URL="http://127.0.0.1:$CROSS_APP_PORT"
export DB_CONNECTION=sqlite DB_DATABASE="$scratch/database.sqlite" DB_URL=
export SESSION_DRIVER=database SESSION_CONNECTION=sqlite SESSION_ENCRYPT=true SESSION_SECURE_COOKIE=false SESSION_EXPIRE_ON_CLOSE=false
export CACHE_STORE=array QUEUE_CONNECTION=sync MAIL_MAILER=array LOG_CHANNEL='"null"'
export LARAVEL_STORAGE_PATH="$scratch/storage" APP_CONFIG_CACHE="$scratch/config.php" APP_ROUTES_CACHE="$scratch/routes.php"
export APP_PACKAGES_CACHE="$scratch/packages.php" APP_SERVICES_CACHE="$scratch/services.php" APP_EVENTS_CACHE="$scratch/events.php"
export AUTH_LOCAL_TOTP=false AUTH_LOCAL_TOTP_RECOVERY_CODES=false AUTH_TOTP_ENROLLMENT=false AUTH_TOTP_BACKUP_CODES=false
export AUTH_PASSKEY_ENABLED=false AUTH_PASSKEY_SIGN_IN_ENABLED=false
export MEMBER_INVITATIONS_LOCAL_PREVIEW=false ACCOUNT_PASSWORD_RECOVERY_ENABLED=false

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
            || $app->getCachedConfigPath() !== $scratch."/config.php"
            || config("permission.teams") !== true) {
            exit(1);
        }
        $settings = config()->all();
        $settings["auth"]["access"]["role_definitions_allowed"] = true;
        $settings["auth"]["access"]["role_assignments_allowed"] = true;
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
        $member = new App\Models\User([
            "name" => "Browser Fixture Member",
            "email" => "browser-member@example.test",
            "password" => getenv("CROSS_APP_FIXTURE_PASSWORD"),
        ]);
        if (!$member->save()) exit(1);
        Illuminate\Support\Facades\DB::table("first_admin_claims")->insert(["id" => 1, "permission_teams" => true]);
        app(Database\Seeders\PermissionCatalogSeeder::class)->run();
    '
)
php -d display_errors=0 -S "127.0.0.1:$CROSS_APP_PORT" -t "$scratch/public" "$root/scripts/local-http-router.php" &
server_pid=$!
wait "$server_pid"
