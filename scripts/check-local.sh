#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."

for env_file in api/.env api/.env.testing; do
    if [ -e "$env_file" ] || [ -L "$env_file" ]; then
        printf 'Use a disposable worktree without %s.\n' "$env_file" >&2
        exit 1
    fi
done

printf 'PHP %s\n' "$(php -r 'echo PHP_VERSION;')"
composer --version
node_version=$(node --version)
printf 'Node %s\n' "$node_version"
printf 'npm %s\n' "$(npm --version)"
pinned_node=$(cat web/.nvmrc)
if [ "$node_version" != "v$pinned_node" ]; then
    printf 'Expected Node %s from web/.nvmrc.\n' "$pinned_node" >&2
    exit 1
fi

scratch=$(mktemp -d)
server_pid=
trap 'if [ -n "$server_pid" ]; then kill "$server_pid" 2>/dev/null || :; wait "$server_pid" 2>/dev/null || :; fi; rm -rf "$scratch"' EXIT
trap 'exit 1' HUP INT TERM

export APP_ENV=testing APP_DEBUG=false APP_CONFIG_CACHE="$scratch/config.php"
export APP_ROUTES_CACHE="$scratch/routes.php"
export CACHE_STORE=array SESSION_DRIVER=array QUEUE_CONNECTION=sync MAIL_MAILER=array
export DB_CONNECTION=sqlite DB_DATABASE="$scratch/database.sqlite" DB_URL=
export APP_KEY
APP_KEY=$(php -r 'echo "base64:".base64_encode(random_bytes(32));')
touch "$DB_DATABASE"

composer --working-dir=api check-platform-reqs
(cd api && php vendor/bin/phpunit && php artisan migrate --no-interaction)
npm --prefix web run api:check
npm --prefix web run test
npm --prefix web run typecheck
./scripts/build-local.sh

# Port zero lets the OS choose an unused loopback port.
unset PHP_CLI_SERVER_WORKERS
php -S 127.0.0.1:0 -t api/public >"$scratch/server.log" 2>&1 &
server_pid=$!
for attempt in 1 2 3 4 5; do
    port=$(sed -n 's/.*(http:\/\/127\.0\.0\.1:\([0-9][0-9]*\)) started.*/\1/p' "$scratch/server.log")
    [ -z "$port" ] || break
    sleep 1
done
if [ -z "$port" ]; then
    cat "$scratch/server.log" >&2
    exit 1
fi

get() {
    curl --noproxy '*' --silent --show-error --max-time 5 "$@"
}
base="http://127.0.0.1:$port"
get --fail "$base/" -o "$scratch/shell.html"
cmp "$scratch/shell.html" web/dist/index.html
asset=$(sed -n 's/.*src="\(\/admin-assets\/assets\/[^"]*\.js\)".*/\1/p' "$scratch/shell.html")
test -n "$asset"
get --fail "$base$asset" -o "$scratch/asset.js"
cmp "$scratch/asset.js" "web/dist/${asset#/admin-assets/}"
get --fail "$base/up" -o /dev/null
health=$(get --fail "$base/api/v1/health")
test "$health" = '{"data":{"status":"ok"}}'
status=$(get -o /dev/null -w '%{http_code}' "$base/api/v1/unknown")
test "$status" = 404
printf 'HTTP smoke passed for /, built JS, /up, /api/v1/health and the unknown API route.\n'
