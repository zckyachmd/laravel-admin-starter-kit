# Shared by the two disposable PostgreSQL checks. Run only in a clean checkout.

fail() {
    printf '%s\n' "$1" >&2
    exit 1
}

start_postgres_qa() {
    for file in .env .env.local .env.testing; do
        [ ! -e "$file" ] && [ ! -L "$file" ] || fail "Use a disposable checkout without api/$file."
    done
    [ -f vendor/autoload.php ] || fail 'Install the locked API dependencies first.'
    command -v docker >/dev/null || fail 'A local Docker Engine is required.'
    php -r 'exit(extension_loaded("pdo_pgsql") && extension_loaded("dom") ? 0 : 1);' ||
        fail 'PHP requires PDO PostgreSQL and DOM.'
    umask 077
    scratch=$(mktemp -d)
    pg_container=
    trap 'if [ -n "$pg_container" ]; then docker rm -f -v "$pg_container" >/dev/null 2>&1 || :; fi; rm -rf "$scratch"' EXIT
    trap 'exit 1' HUP INT TERM
    mkdir -p "$scratch/storage/logs" "$scratch/storage/framework/cache/data" "$scratch/storage/framework/sessions" "$scratch/storage/framework/views"
    POSTGRES_PASSWORD=$(php -r 'echo bin2hex(random_bytes(24));')
    export POSTGRES_PASSWORD
    pg_container=$(docker run --detach --rm --pull missing --publish 127.0.0.1::5432 \
        --label starter-kit.disposable-postgres-qa=true \
        --env POSTGRES_USER=qa_admin --env POSTGRES_DB=admin_qa --env POSTGRES_PASSWORD \
        postgres:17-alpine) || fail 'Could not start the disposable PostgreSQL 17 container.'
    port_binding=$(docker port "$pg_container" 5432/tcp) || fail 'Could not find the disposable PostgreSQL port.'
    case "$port_binding" in 127.0.0.1:[0-9]*) port=${port_binding#*:};; *) fail 'Expected a single loopback-only port.';; esac
    case "$port" in *[!0-9]*|'') fail 'Invalid disposable port.';; esac
    ready=false
    for _attempt in $(seq 30); do
        # TCP, not socket readiness: the image uses a temporary socket-only server during init.
        if docker exec "$pg_container" pg_isready -h 127.0.0.1 -p 5432 -U qa_admin -d admin_qa >/dev/null; then
            ready=true
            break
        fi
        sleep 1
    done
    [ "$ready" = true ] || fail 'Disposable PostgreSQL did not become ready.'
    export APP_ENV=testing APP_DEBUG=false DB_CONNECTION=pgsql DB_HOST=127.0.0.1 DB_PORT="$port" DB_URL=
    export DB_DATABASE=admin_qa DB_USERNAME=qa_admin DB_PASSWORD="$POSTGRES_PASSWORD" DB_SSLMODE=disable
    export SESSION_CONNECTION=pgsql APP_CONFIG_CACHE="$scratch/config.php" APP_ROUTES_CACHE="$scratch/routes.php"
    export APP_EVENTS_CACHE="$scratch/events.php" APP_PACKAGES_CACHE="$scratch/packages.php" APP_SERVICES_CACHE="$scratch/services.php"
    export LARAVEL_STORAGE_PATH="$scratch/storage"
    unset POSTGRES_PASSWORD DB_SSLROOTCERT
}
