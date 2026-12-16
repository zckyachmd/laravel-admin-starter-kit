#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."

for env_file in api/.env api/.env.local api/.env.testing web/.env web/.env.local web/.env.production web/.env.production.local; do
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

umask 077
scratch=$(mktemp -d)
server_pid=
trap 'if [ -n "$server_pid" ]; then kill "$server_pid" 2>/dev/null || :; wait "$server_pid" 2>/dev/null || :; fi; rm -rf "$scratch"' EXIT
trap 'exit 1' HUP INT TERM

export PORTAL_PREFIX=
export APP_ENV=testing APP_DEBUG=false APP_CONFIG_CACHE="$scratch/config.php"
export APP_ROUTES_CACHE="$scratch/routes.php" APP_EVENTS_CACHE="$scratch/events.php"
export APP_PACKAGES_CACHE="$scratch/packages.php" APP_SERVICES_CACHE="$scratch/services.php"
export LARAVEL_STORAGE_PATH="$scratch/storage"
mkdir -p "$LARAVEL_STORAGE_PATH/framework/cache" "$LARAVEL_STORAGE_PATH/framework/views" "$LARAVEL_STORAGE_PATH/logs"
export CACHE_STORE=array SESSION_DRIVER=array QUEUE_CONNECTION=sync MAIL_MAILER=array
export DB_CONNECTION=sqlite DB_DATABASE="$scratch/database.sqlite" DB_URL=
export APP_KEY
APP_KEY=$(php -r 'echo "base64:".base64_encode(random_bytes(32));')
touch "$DB_DATABASE"

composer --working-dir=api check-platform-reqs
sh scripts/check-quality.sh php
(cd api && DB_DATABASE=:memory: php vendor/bin/phpunit)
npm --prefix web run api:routes
npm --prefix web run test
npm --prefix web run typecheck
npm --prefix web run lint
./scripts/build-local.sh

# Keep the HTTP profile closed without overriding PHPUnit fixture flags.
export ACCOUNT_PASSWORD_RECOVERY_ENABLED=false AUTH_PASSKEY_ENABLED=false PORTAL_REALTIME_ENABLED=false
export TEAM_WORKSPACE_ENABLED=false TEAM_ACCESS_REQUESTS_ENABLED=false TEAM_MEMBER_ADMISSION_ENABLED=false
export PORTAL_ROLE_DEFINITIONS_ENABLED=false PORTAL_ROLE_ASSIGNMENTS_ENABLED=false
export WEB_PUSH_ENABLED=false SESSION_EXPIRE_ON_CLOSE=false

smoke_email=profile-smoke@example.test
smoke_password=$(php -r 'echo bin2hex(random_bytes(24));')
smoke_name='Updated Smoke Admin'
disabled_email=disabled-smoke@example.test
disabled_name='Disabled %_ Sample'
member_password=$(php -r 'echo bin2hex(random_bytes(24));')
printf '%s\n' "$smoke_password" | (
    cd api
    INSTALL_ADMIN_NAME='Smoke Admin' INSTALL_ADMIN_USERNAME=smoke-admin INSTALL_ADMIN_EMAIL="$smoke_email" \
        INSTALL_DEFAULT_TEAM_NAME='Smoke workspace' php artisan app:install --no-interaction --password-stdin
)
if ! (cd api && DISABLED_EMAIL="$disabled_email" DISABLED_NAME="$disabled_name" MEMBER_PASSWORD="$member_password" php <<'PHP'
<?php
require 'vendor/autoload.php';
(require 'bootstrap/app.php')->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$disabled = new App\Models\User([
    'name' => getenv('DISABLED_NAME'),
    'email' => getenv('DISABLED_EMAIL'),
    'password' => getenv('MEMBER_PASSWORD'),
]);
$disabled->is_disabled = true;
$disabled->saveOrFail();
PHP
) >/dev/null 2>&1; then
    printf 'Could not create the disposable disabled account.\n' >&2
    exit 1
fi

# Port zero lets the OS choose an unused loopback port.
unset PHP_CLI_SERVER_WORKERS
# Use persistent sessions and Laravel's normal HTTP CSRF validation.
# Keep quotes in LOG_CHANNEL so Laravel resolves the named channel.
portal_prefix=${SMOKE_PORTAL_PREFIX:-}
portal_mount=${portal_prefix:+/$portal_prefix}
APP_ENV=local PORTAL_PREFIX="$portal_prefix" SESSION_DRIVER=database SESSION_CONNECTION=sqlite LOG_CHANNEL='"null"' \
    php -d display_errors=0 -d log_errors=0 -S 127.0.0.1:0 -t api/public scripts/local-http-router.php >"$scratch/server.log" 2>&1 &
server_pid=$!
for _attempt in 1 2 3 4 5; do
    port=$(sed -n 's/.*(http:\/\/127\.0\.0\.1:\([0-9][0-9]*\)) started.*/\1/p' "$scratch/server.log")
    [ -z "$port" ] || break
    sleep 1
done
if [ -z "$port" ]; then
    printf 'Disposable HTTP server did not report a loopback port.\n' >&2
    exit 1
fi

get() {
    curl -q --noproxy '*' --silent --show-error --max-time 5 "$@"
}
base="http://127.0.0.1:$port"
sign_in="$base$portal_mount/login"
test "$(get -o /dev/null -w '%{http_code}' "$base/")" = 302
test "$(get -L -o /dev/null -w '%{url_effective}' "$base/")" = "$sign_in"
get --fail "$sign_in" -o "$scratch/shell.html"
grep -Fq 'id="root"' "$scratch/shell.html"
get --fail "$base/api/v1/auth/capabilities" -o "$scratch/capabilities.json"
php -r '
    $data = json_decode(file_get_contents($argv[1]), true, flags: JSON_THROW_ON_ERROR)["data"] ?? [];
    exit(($data["portal_prefix"] ?? null) === $argv[2]
        && ($data["password_recovery"] ?? null) === "off"
        && ($data["passkey_sign_in"] ?? null) === false
        && ($data["remember_session"] ?? null) === true && empty($data["realtime"]) ? 0 : 1);
' "$scratch/capabilities.json" "$portal_prefix"
test "$(get -o /dev/null -w '%{http_code}' "$base$portal_mount/missing.js")" = 404
test "$(get -o /dev/null -w '%{http_code}' "$base/portal-assets/assets/missing.js")" = 404
asset=$(php -r '
    $manifest = json_decode(file_get_contents($argv[1]), true, flags: JSON_THROW_ON_ERROR);
    echo "/portal-assets/".$manifest["index.html"]["file"];
' web/dist/manifest.json)
test -n "$asset"
grep -Fq "$asset" "$scratch/shell.html"
get --fail "$base$asset" -o "$scratch/asset.js"
cmp "$scratch/asset.js" "web/dist/${asset#/portal-assets/}"
get --fail "$base/up" -o /dev/null
health=$(get --fail "$base/api/v1/health")
test "$health" = '{"data":{"status":"ok"}}'
status=$(get -o /dev/null -w '%{http_code}' "$base/api/v1/unknown")
test "$status" = 404
printf 'HTTP smoke passed for the landing redirect, sign-in, built JS, /up, /api/v1/health and the unknown API route.\n'

jar="$scratch/cookies"
touch "$jar"
account_request() {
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

preferences_request() {
    preferences_status=$1
    shift
    account_request "$preferences_status" account/preferences -H 'Content-Type: application/json' "$@"
    if ! php -r '
        $response = json_decode(file_get_contents($argv[1]), true, 512, JSON_THROW_ON_ERROR);
        if ($argv[2] === "200") {
            $data = $response["data"] ?? [];
            ksort($data);
            exit(array_keys($response) === ["data"] &&
                $data === ["locale" => $argv[3], "theme" => $argv[4], "timezone" => null, "web_push_enabled" => true] ? 0 : 1);
        }
        $errors = $response["errors"] ?? [];
        exit(is_string($response["message"] ?? null) && !isset($response["data"]) &&
            ($argv[2] !== "422" || $errors !== []) ? 0 : 1);
    ' "$scratch/response.json" "$preferences_status" "$expected_locale" "$expected_theme" 2>/dev/null; then
        printf 'Preferences smoke received an unexpected HTTP %s response body.\n' "$preferences_status" >&2
        exit 1
    fi
}

expected_locale=en
expected_theme=system
saved_preferences='{"locale":"id","theme":"dark"}'
account_request 204 auth/csrf
csrf=$(csrf_header)
preferences_request 401
preferences_request 401 -X PUT -H "$csrf" --data "$saved_preferences"
account_request 200 auth/login -X POST -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"email\":\"$smoke_email\",\"password\":\"$smoke_password\"}"
csrf=$(csrf_header)
account_request 200 account/profile -X PATCH -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"name\":\"$smoke_name\"}"
account_request 200 auth/session
if ! php -r '
    $identity = json_decode(file_get_contents($argv[1]), true)["data"] ?? [];
    exit(($identity["name"] ?? null) === $argv[2] && ($identity["email"] ?? null) === $argv[3] ? 0 : 1);
' "$scratch/response.json" "$smoke_name" "$smoke_email" 2>/dev/null; then
    printf 'Profile smoke session did not return the saved name and original email.\n' >&2
    exit 1
fi
csrf=$(csrf_header)
account_request 204 auth/logout -X POST -H "$csrf"
csrf=$(csrf_header)
account_request 401 account/profile -X PATCH -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"name\":\"$smoke_name\"}"
printf 'Profile HTTP smoke passed for sign-in, profile update, session, logout and guest denial.\n'

account_request 404 admin/users
account_request 404 portal/users
account_request 401 users
if ! status=$(get -H 'Accept: text/html' -D "$scratch/directory.headers" \
    -o "$scratch/directory.html" -w '%{http_code}' "$base$portal_mount/users" 2>/dev/null) ||
    [ "$status" != 200 ] || ! cmp -s "$scratch/directory.html" "$scratch/shell.html" ||
    grep -Fq -e "$smoke_email" -e "$smoke_name" -e "$disabled_email" -e "$disabled_name" \
        "$scratch/directory.headers" "$scratch/directory.html" "$scratch/response.json"; then
    printf 'Directory smoke failed for the public entry and guest API denial.\n' >&2
    exit 1
fi

first_jar=$jar
second_jar="$scratch/other-cookies"
touch "$second_jar"
for jar in "$first_jar" "$second_jar"; do
    account_request 204 auth/csrf
    csrf=$(csrf_header)
    account_request 200 auth/login -X POST -H "$csrf" -H 'Content-Type: application/json' \
        --data "{\"email\":\"$smoke_email\",\"password\":\"$smoke_password\"}"
    account_request 200 auth/session
done

replacement_password=$(php -r 'echo bin2hex(random_bytes(24));')
jar=$first_jar
csrf=$(csrf_header)
account_request 204 account/password -X PUT -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"current_password\":\"$smoke_password\",\"password\":\"$replacement_password\",\"password_confirmation\":\"$replacement_password\"}"
for jar in "$first_jar" "$second_jar"; do
    account_request 401 auth/session
done

first_jar="$scratch/replacement-cookies"
second_jar="$scratch/replacement-other-cookies"
touch "$first_jar" "$second_jar"
jar=$first_jar
account_request 204 auth/csrf
csrf=$(csrf_header)
account_request 422 auth/login -X POST -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"email\":\"$smoke_email\",\"password\":\"$smoke_password\"}"
for jar in "$first_jar" "$second_jar"; do
    account_request 204 auth/csrf
    csrf=$(csrf_header)
    account_request 200 auth/login -X POST -H "$csrf" -H 'Content-Type: application/json' \
        --data "{\"email\":\"$smoke_email\",\"password\":\"$replacement_password\"}"
    account_request 200 auth/session
done
printf 'Password HTTP smoke passed for password change, denial of both previous sessions and old password, and both replacement sign-ins.\n'

jar=$first_jar
account_request 200 account/sessions
if ! php -r '
    $response = json_decode(file_get_contents($argv[1]), true);
    $sessions = $response["data"] ?? null;
    if (!is_array($response) || count($response) !== 1 ||
        !is_array($sessions) || !array_is_list($sessions) || count($sessions) !== 2) {
        exit(1);
    }
    foreach ($sessions as $index => $session) {
        $current = $index === 0;
        if (!is_array($session) || count($session) !== 4 ||
            ($session["is_current"] ?? null) !== $current ||
            !array_key_exists("device_label", $session) ||
            ($session["device_label"] !== null && !is_string($session["device_label"])) ||
            !is_string($session["last_active_at"] ?? null) ||
            !array_key_exists("session_token", $session)) {
            exit(1);
        }
        $selector = $session["session_token"];
        if ($current ? $selector !== null :
            (!is_string($selector) || trim($selector) === "" || strlen($selector) > 1024)) {
            exit(1);
        }
    }
    echo json_encode(["session_token" => $sessions[1]["session_token"]], JSON_THROW_ON_ERROR);
' "$scratch/response.json" >"$scratch/revoke.json" 2>/dev/null; then
    printf 'Session smoke did not receive the expected current and revocable session entries.\n' >&2
    exit 1
fi
csrf=$(csrf_header)
account_request 204 account/sessions/revoke -X POST -H "$csrf" -H 'Content-Type: application/json' \
    --data-binary "@$scratch/revoke.json"
jar=$second_jar
account_request 401 auth/session
jar=$first_jar
account_request 200 auth/session
printf 'Session HTTP smoke passed for listing, selective revocation and continued access from the current session.\n'

preferences_request 200
csrf=$(csrf_header)
preferences_request 419 -X PUT --data "$saved_preferences"
preferences_request 419 -X PUT -H 'X-XSRF-TOKEN: invalid' --data "$saved_preferences"
preferences_request 422 -X PUT -H "$csrf" --data '{}'
preferences_request 422 -X PUT -H "$csrf" --data '{"locale":"fr","theme":"sepia"}'
preferences_request 200

expected_locale=id
expected_theme=dark
preferences_request 200 -X PUT -H "$csrf" --data "$saved_preferences"
csrf=$(csrf_header)
account_request 204 auth/logout -X POST -H "$csrf"
csrf=$(csrf_header)
account_request 200 auth/login -X POST -H "$csrf" -H 'Content-Type: application/json' \
    --data "{\"email\":\"$smoke_email\",\"password\":\"$replacement_password\"}"
preferences_request 200

if ! status=$(get -b "$jar" -H 'Accept: text/html' -o "$scratch/directory.html" \
    -w '%{http_code}' "$base$portal_mount/users" 2>/dev/null) ||
    [ "$status" != 200 ] || ! cmp -s "$scratch/directory.html" "$scratch/shell.html"; then
    printf 'Directory smoke did not receive the built HTML entry for an admin.\n' >&2
    exit 1
fi

if [ "$portal_prefix" != portal ]; then
    old_status=$(get -b "$jar" -o /dev/null -w '%{http_code}' "$base/portal/users")
    test "$old_status" = 404
fi

directory_request() {
    query=$1
    shift
    account_request 200 "users$query" -D "$scratch/directory.headers"
    if ! php -r '
        [, $body, $headers, $adminEmail, $adminName, $disabledEmail, $disabledName,
            $page, $perPage, $total] = $argv;
        preg_match("/^cache-control:[^\S\r\n]*([^\r\n]+)/mi", file_get_contents($headers), $cache);
        $directives = array_map("trim", explode(",", strtolower($cache[1] ?? "")));
        sort($directives);
        if ($directives !== ["no-store", "private"]) {
            exit(1);
        }

        $response = json_decode(file_get_contents($body), true, 512, JSON_THROW_ON_ERROR);
        $data = $response["data"] ?? null;
        $meta = $response["meta"] ?? null;
        $expectedRows = array_slice($argv, 10);
        if (!is_array($response) || count($response) !== 2 ||
            !is_array($data) || !array_is_list($data) || count($data) !== count($expectedRows) ||
            !is_array($meta)) {
            exit(1);
        }
        ksort($meta);
        if ($meta !== ["current_page" => (int) $page, "last_page" => max(1, (int) ceil($total / $perPage)),
            "per_page" => (int) $perPage, "total" => (int) $total]) {
            exit(1);
        }
        foreach ($data as $index => $row) {
            $admin = $expectedRows[$index] === "admin";
            $disabled = $expectedRows[$index] === "disabled";
            if (!is_array($row) || !is_int($row["id"] ?? null)) {
                exit(1);
            }
            ksort($row);
            if ($row !== ["email" => $admin ? $adminEmail : $disabledEmail, "id" => $row["id"],
                "is_admin" => $admin, "is_disabled" => $disabled, "name" => $admin ? $adminName : $disabledName,
                "platform_role" => $admin ? "super-admin" : null]) {
                exit(1);
            }
        }
    ' "$scratch/response.json" "$scratch/directory.headers" "$smoke_email" "$smoke_name" \
        "$disabled_email" "$disabled_name" "$@" 2>/dev/null; then
        printf 'Directory smoke received unexpected cache headers, rows or pagination for %s.\n' \
            "${query:-the unfiltered directory}" >&2
        exit 1
    fi
}

directory_request '' 1 25 2 disabled admin
member_id=$(php -r 'echo json_decode(file_get_contents($argv[1]), true)["data"][0]["id"];' "$scratch/response.json")
admin_id=$(php -r 'echo json_decode(file_get_contents($argv[1]), true)["data"][1]["id"];' "$scratch/response.json")
directory_request '?q=%25' 1 25 1 disabled
directory_request '?q=_' 1 25 1 disabled
directory_request '?q=PROFILE-SMOKE%40' 1 25 1 admin
directory_request '?status=disabled' 1 25 1 disabled
directory_request '?status=active' 1 25 1 admin
directory_request '?page=2&per_page=1' 2 1 2 admin
printf 'Directory HTTP smoke passed for guest denial, admin entry, safe fields, search, status, pagination and private no-store caching.\n'

# Status operation follows the current OpenAPI contract.
status_request() {
    csrf=$(csrf_header)
    account_request "$1" "users/$2/status" -X PATCH -H "$csrf" -H 'Content-Type: application/json' \
        --data "{\"is_disabled\":$3}"
}

member_status() {
    status_request 200 "$member_id" "$1"
    if ! php -r '
        [, $body, $id, $name, $email, $disabled] = $argv;
        $response = json_decode(file_get_contents($body), true, 512, JSON_THROW_ON_ERROR);
        $row = $response["data"] ?? null;
        if (count($response) !== 1 || !is_array($row)) {
            exit(1);
        }
        ksort($row);
        exit($row === ["email" => $email, "id" => (int) $id, "is_admin" => false,
            "is_disabled" => ($disabled === "true"), "name" => $name] ? 0 : 1);
    ' "$scratch/response.json" "$member_id" "$disabled_name" "$disabled_email" "$1" 2>/dev/null; then
        printf 'User status smoke received an unexpected member record.\n' >&2
        exit 1
    fi
}

status_request 409 "$admin_id" true
member_status false
directory_request '?status=disabled' 1 25 0
directory_request '?status=active' 1 25 2 member admin

member_jar="$scratch/member-cookies"
jar=$member_jar
touch "$jar"
account_request 204 auth/csrf
csrf=$(csrf_header)
printf '{"email":"%s","password":"%s"}' "$disabled_email" "$member_password" |
    account_request 200 auth/login -X POST -H "$csrf" -H 'Content-Type: application/json' --data-binary @-
account_request 403 auth/session
csrf=$(csrf_header)
preferences_request 403
preferences_request 403 -X PUT -H "$csrf" --data '{"locale":"en","theme":"light"}'
cp "$member_jar" "$scratch/prior-member-cookies"

jar=$first_jar
member_status true
directory_request '?status=disabled' 1 25 1 disabled
directory_request '?status=active' 1 25 1 admin
jar=$member_jar
account_request 401 auth/session

jar="$scratch/disabled-login-cookies"
touch "$jar"
account_request 204 auth/csrf
csrf=$(csrf_header)
printf '{"email":"%s","password":"%s"}' "$disabled_email" "$member_password" |
    account_request 422 auth/login -X POST -H "$csrf" -H 'Content-Type: application/json' --data-binary @-
jar=$first_jar
member_status false
jar="$scratch/prior-member-cookies"
account_request 401 auth/session
jar=$first_jar
account_request 200 auth/session
printf 'User status HTTP smoke passed for administrator protection, status filters, session revocation, disabled sign-in denial and continued admin access.\n'

history_path="users/status-history?user_id=$member_id"
account_request 200 "$history_path"
if ! php -r '
    $response = json_decode(file_get_contents($argv[1]), true, 512, JSON_THROW_ON_ERROR);
    $rows = $response["data"] ?? null;
    $meta = $response["meta"] ?? null;
    if (count($response) !== 2 || !is_array($rows) || !array_is_list($rows) ||
        count($rows) !== 3 || !is_array($meta)) {
        exit(1);
    }
    ksort($meta);
    if ($meta !== ["current_page" => 1, "last_page" => 1, "per_page" => 25, "total" => 3]) {
        exit(1);
    }
    foreach ($rows as $row) {
        if (!is_array($row)) {
            exit(1);
        }
        $keys = array_keys($row);
        sort($keys);
        if ($keys !== ["actor_name", "id", "new_is_disabled", "occurred_at", "old_is_disabled"] ||
            $row["actor_name"] !== $argv[2] || !is_int($row["id"]) || $row["id"] < 1 ||
            !is_string($row["occurred_at"]) ||
            !preg_match("/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/D", $row["occurred_at"])) {
            exit(1);
        }
    }
    $ids = array_column($rows, "id");
    if ($ids[0] <= $ids[1] || $ids[1] <= $ids[2]) {
        exit(1);
    }
    $transitions = array_map(fn ($row) => [$row["old_is_disabled"], $row["new_is_disabled"]], $rows);
    exit($transitions === [[true, false], [false, true], [true, false]] ? 0 : 1);
' "$scratch/response.json" "$smoke_name" 2>/dev/null; then
    printf 'Status history smoke received unexpected fields, transitions or pagination.\n' >&2
    exit 1
fi
account_request 200 "users/status-history?user_id=$admin_id"
if ! php -r '
    $response = json_decode(file_get_contents($argv[1]), true, 512, JSON_THROW_ON_ERROR);
    exit(($response["data"] ?? null) === [] && ($response["meta"]["total"] ?? null) === 0 ? 0 : 1);
' "$scratch/response.json" 2>/dev/null; then
    printf 'Status history smoke expected no events for the admin account.\n' >&2
    exit 1
fi
unknown_id=$((member_id + admin_id))
account_request 404 "users/status-history?user_id=$unknown_id"
account_request 422 'users/status-history?user_id=0'

jar="$scratch/history-cookies"
touch "$jar"
account_request 401 "$history_path"
account_request 204 auth/csrf
csrf=$(csrf_header)
printf '{"email":"%s","password":"%s"}' "$disabled_email" "$member_password" |
    account_request 200 auth/login -X POST -H "$csrf" -H 'Content-Type: application/json' --data-binary @-
unset member_password
account_request 403 "$history_path"
jar=$first_jar
printf 'Status history HTTP smoke passed for scoped history, safe fields, pagination, validation, missing target and access control.\n'

preferences_request 200
printf 'Preferences HTTP smoke passed for defaults, save and read after sign-in, validation, CSRF, guest denial and non-admin denial.\n'
