#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/../api"

# Never use a checkout's environment file or any running server.
if [ -e .env ] || [ -L .env ] || [ -e .env.testing ] || [ -L .env.testing ]; then
    printf 'Use a disposable worktree without api/.env or api/.env.testing.\n' >&2
    exit 1
fi
if [ "$(id -u)" = 0 ]; then
    printf 'Run the disposable MySQL check as an unprivileged user.\n' >&2
    exit 1
fi

if [ -z "${MYSQL_BIN_DIR:-}" ]; then
    mysqld=$(command -v mysqld) || { printf 'MySQL 8.4 server binaries are required.\n' >&2; exit 1; }
    MYSQL_BIN_DIR=$(dirname "$mysqld")
fi
for binary in mysqld mysql mysqladmin; do
    test -x "$MYSQL_BIN_DIR/$binary" || { printf 'Missing MySQL binary: %s\n' "$binary" >&2; exit 1; }
done
"$MYSQL_BIN_DIR/mysqld" --no-defaults --version | grep -q 'Ver 8\.4\.' ||
    { printf 'Expected MySQL 8.4. Set MYSQL_BIN_DIR to its bin directory.\n' >&2; exit 1; }
php -r 'exit(extension_loaded("pdo_mysql") && extension_loaded("dom") ? 0 : 1);' ||
    { printf 'PHP requires PDO MySQL and DOM for this check.\n' >&2; exit 1; }

umask 077
scratch=$(mktemp -d /tmp/admin-kit-mysql.XXXXXX)
worker=
cleanup() {
    if [ -n "$worker" ]; then
        kill "$worker" 2>/dev/null || :
        wait "$worker" 2>/dev/null || :
    fi
    rm -rf "$scratch"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
mkdir -p "$scratch/data" "$scratch/storage/logs" "$scratch/storage/framework/cache/data" "$scratch/storage/framework/sessions" "$scratch/storage/framework/views"

"$MYSQL_BIN_DIR/mysqld" --no-defaults --initialize-insecure --datadir="$scratch/data" --log-error="$scratch/mysql.log"
"$MYSQL_BIN_DIR/mysqld" --no-defaults --datadir="$scratch/data" --socket="$scratch/mysql.sock" \
    --pid-file="$scratch/mysql.pid" --skip-networking --mysqlx=OFF --performance-schema=OFF \
    --innodb-buffer-pool-size=64M --log-error="$scratch/mysql.log" &
worker=$!
for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
    if "$MYSQL_BIN_DIR/mysqladmin" --no-defaults --protocol=socket --socket="$scratch/mysql.sock" -u root ping --silent 2>/dev/null; then
        break
    fi
    kill -0 "$worker" 2>/dev/null || { printf 'Temporary MySQL failed to start.\n' >&2; exit 1; }
    sleep 1
done
"$MYSQL_BIN_DIR/mysql" --no-defaults --protocol=socket --socket="$scratch/mysql.sock" -u root \
    -e 'SELECT VERSION() AS runtime, @@skip_networking AS socket_only; CREATE DATABASE admin_qa CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;'

# Reuse the native suite configuration; swap only the disposable connection.
php -r '
    $dom = new DOMDocument();
    $dom->load("phpunit.xml");
    $root = $dom->documentElement;
    $root->setAttribute("bootstrap", getcwd()."/".$root->getAttribute("bootstrap"));
    foreach ($dom->getElementsByTagName("directory") as $dir) {
        $dir->nodeValue = getcwd()."/".$dir->textContent;
    }
    foreach ($dom->getElementsByTagName("env") as $env) {
        $name = $env->getAttribute("name");
        if ($name === "DB_CONNECTION" || $name === "DB_DATABASE") {
            $env->setAttribute("value", $name === "DB_CONNECTION" ? "mysql" : "admin_qa");
        }
    }
    $dom->save($argv[1]);
' "$scratch/phpunit.xml"

export DB_HOST=localhost DB_PORT=0 DB_SOCKET="$scratch/mysql.sock" DB_USERNAME=root DB_PASSWORD= DB_URL=
export SESSION_CONNECTION=mysql LARAVEL_STORAGE_PATH="$scratch/storage"
export APP_CONFIG_CACHE="$scratch/config.php" APP_ROUTES_CACHE="$scratch/routes.php"
classes='AuthTest AccountPasswordTest AccountPreferencesTest AccountProfileTest AccountSessionsTest UserDirectoryTest UserStatusTest UserStatusHistoryTest DatabaseInstallTest TeamLifecycleTest TeamGlobalAccountStatusTest TeamNotificationIsolationTest NotificationRecipientPermissionsTest RealtimeInboxTest'
for class in $classes; do
    [ -n "$(find tests -name "$class.php")" ] ||
        { printf 'Required MySQL checkpoint is missing: %s\n' "$class" >&2; exit 1; }
done
run_selected() {
    php vendor/bin/phpunit --configuration "$scratch/phpunit.xml" --fail-on-empty-test-suite --filter "$1"
}

if [ "$#" -gt 0 ]; then
    run_selected "$1"
else
    # Fresh-install classes deliberately change schema modes. Isolate named
    # classes from each other's RefreshDatabase process state on this socket.
    for class in $classes; do
        "$MYSQL_BIN_DIR/mysql" --no-defaults --protocol=socket --socket="$scratch/mysql.sock" -u root \
            -e 'DROP DATABASE admin_qa; CREATE DATABASE admin_qa CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;'
        printf 'MySQL checkpoint: %s\n' "$class"
        run_selected "$class"
    done
fi
