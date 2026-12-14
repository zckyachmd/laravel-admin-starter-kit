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
(cd api && DB_DATABASE=:memory: php vendor/bin/phpunit && php artisan migrate --no-interaction)
npm --prefix web run api:check
npm --prefix web run test
npm --prefix web run typecheck
./scripts/build-local.sh

smoke_email=profile-smoke@example.test
smoke_password=$(php -r 'echo bin2hex(random_bytes(24));')
smoke_name='Updated Smoke Admin'
if ! (cd api && SMOKE_EMAIL="$smoke_email" SMOKE_PASSWORD="$smoke_password" LOG_CHANNEL='"null"' php <<'PHP'
<?php
require 'vendor/autoload.php';
(require 'bootstrap/app.php')->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$admin = new App\Models\User([
    'name' => 'Smoke Admin',
    'email' => getenv('SMOKE_EMAIL'),
    'password' => getenv('SMOKE_PASSWORD'),
]);
$admin->is_admin = true;
exit($admin->save() ? 0 : 1);
PHP
) >/dev/null 2>&1; then
    printf 'Could not create the disposable profile smoke admin.\n' >&2
    exit 1
fi

# Port zero lets the OS choose an unused loopback port.
unset PHP_CLI_SERVER_WORKERS
# Use persistent sessions and Laravel's normal HTTP CSRF validation.
# Keep quotes in LOG_CHANNEL so Laravel resolves the named channel.
APP_ENV=local SESSION_DRIVER=database SESSION_CONNECTION=sqlite LOG_CHANNEL='"null"' \
    php -d display_errors=0 -d log_errors=0 -S 127.0.0.1:0 -t api/public >"$scratch/server.log" 2>&1 &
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
    curl -q --noproxy '*' --silent --show-error --max-time 5 "$@"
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

jar="$scratch/cookies"
touch "$jar"
identity_request() {
    expected=$1
    path=$2
    shift 2
    if ! status=$(get -b "$jar" -c "$jar" -H 'Accept: application/json' \
        -o "$scratch/response.json" -w '%{http_code}' "$@" "$base/api/v1/$path" 2>/dev/null) ||
        [ "$status" != "$expected" ]; then
        printf 'Account smoke failed for %s (expected HTTP %s, got %s).\n' \
            "$path" "$expected" "${status:-no response}" >&2
        exit 1
    fi
}

csrf_header() {
    # Read the current token after each response that can rotate it.
    token=$(awk -F '\t' '$6 == "XSRF-TOKEN" { print $7 }' "$jar")
    if [ -z "$token" ]; then
        printf 'Account smoke did not receive a CSRF cookie.\n' >&2
        exit 1
    fi
    php -r 'echo "X-XSRF-TOKEN: ".rawurldecode($argv[1]);' "$token"
}

identity_request 204 identity/csrf
csrf=$(csrf_header)
identity_request 200 identity/login -X POST -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"email\":\"$smoke_email\",\"password\":\"$smoke_password\"}"
csrf=$(csrf_header)
identity_request 200 account/profile -X PATCH -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"name\":\"$smoke_name\"}"
identity_request 200 identity/session
if ! php -r '
    $identity = json_decode(file_get_contents($argv[1]), true)["data"] ?? [];
    exit(($identity["name"] ?? null) === $argv[2] && ($identity["email"] ?? null) === $argv[3] ? 0 : 1);
' "$scratch/response.json" "$smoke_name" "$smoke_email" 2>/dev/null; then
    printf 'Profile smoke session did not return the saved name and original email.\n' >&2
    exit 1
fi
csrf=$(csrf_header)
identity_request 204 identity/logout -X POST -H "$csrf"
csrf=$(csrf_header)
identity_request 401 account/profile -X PATCH -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"name\":\"$smoke_name\"}"
printf 'Profile HTTP smoke passed for sign-in, profile update, session, logout and guest denial.\n'

first_jar=$jar
second_jar="$scratch/other-cookies"
touch "$second_jar"
for jar in "$first_jar" "$second_jar"; do
    identity_request 204 identity/csrf
    csrf=$(csrf_header)
    identity_request 200 identity/login -X POST -H "$csrf" -H 'Content-Type: application/json' \
        --data "{\"email\":\"$smoke_email\",\"password\":\"$smoke_password\"}"
    identity_request 200 identity/session
done

replacement_password=$(php -r 'echo bin2hex(random_bytes(24));')
jar=$first_jar
csrf=$(csrf_header)
identity_request 204 account/password -X PUT -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"current_password\":\"$smoke_password\",\"password\":\"$replacement_password\",\"password_confirmation\":\"$replacement_password\"}"
for jar in "$first_jar" "$second_jar"; do
    identity_request 401 identity/session
done

jar=$first_jar
identity_request 204 identity/csrf
csrf=$(csrf_header)
identity_request 422 identity/login -X POST -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"email\":\"$smoke_email\",\"password\":\"$smoke_password\"}"
csrf=$(csrf_header)
identity_request 200 identity/login -X POST -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"email\":\"$smoke_email\",\"password\":\"$replacement_password\"}"
identity_request 200 identity/session
printf 'Password HTTP smoke passed for password change, denial of both previous sessions and old password, and replacement sign-in.\n'
