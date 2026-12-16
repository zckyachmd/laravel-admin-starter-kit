#!/usr/bin/env sh
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
trap 'exit 1' HUP INT TERM

# Larastan boots Laravel; never use the application's configured services.
env -i PATH="$PATH" HOME="$scratch" TMPDIR="$scratch" APP_ENV=testing APP_DEBUG=false \
    APP_CONFIG_CACHE="$scratch/config.php" APP_ROUTES_CACHE="$scratch/routes.php" \
    APP_EVENTS_CACHE="$scratch/events.php" APP_PACKAGES_CACHE="$scratch/packages.php" \
    APP_SERVICES_CACHE="$scratch/services.php" LARAVEL_STORAGE_PATH="$scratch" \
    DB_CONNECTION=sqlite DB_DATABASE=:memory: DB_URL= SESSION_DRIVER=array \
    CACHE_STORE=array QUEUE_CONNECTION=sync MAIL_MAILER=array \
    composer --working-dir=api qa:static

npm --prefix web run qa:static
