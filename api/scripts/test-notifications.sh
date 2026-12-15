#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
umask 077
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
trap 'exit 1' HUP INT TERM
mkdir -p "$scratch/storage/logs" "$scratch/storage/framework/cache/data" \
    "$scratch/storage/framework/sessions" "$scratch/storage/framework/views"

# Ignore env, cached config, credentials and network endpoints from the running dev container.
env -i PATH="$PATH" HOME="$scratch" TMPDIR="$scratch" \
    APP_ENV=testing APP_DEBUG=false DB_CONNECTION=sqlite DB_DATABASE=:memory: DB_URL= \
    QUEUE_CONNECTION=sync SESSION_DRIVER=array CACHE_STORE=array MAIL_MAILER=array \
    WEB_PUSH_ENABLED=false PORTAL_REALTIME_ENABLED=false BROADCAST_CONNECTION=null \
    LARAVEL_STORAGE_PATH="$scratch/storage" APP_CONFIG_CACHE="$scratch/config.php" \
    APP_ROUTES_CACHE="$scratch/routes.php" APP_EVENTS_CACHE="$scratch/events.php" \
    APP_PACKAGES_CACHE="$scratch/packages.php" APP_SERVICES_CACHE="$scratch/services.php" \
    php vendor/bin/phpunit --filter \
    'PortalNotificationDeliveryTest|PortalNotificationRecipientPermissionsTest|PortalRealtimeInboxTest|PortalWebPushTest|PortalAccessRequestsTest|AccountPreferencesTest|RequestTraceTest'
