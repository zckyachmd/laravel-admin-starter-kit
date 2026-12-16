#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/../api"

fail() {
    printf '%s\n' "$1" >&2
    exit 1
}

# Never use the checkout's environment or connect to an existing server.
if [ -e .env ] || [ -L .env ] || [ -e .env.testing ] || [ -L .env.testing ]; then
    fail 'Use a disposable worktree without api/.env or api/.env.testing.'
fi
[ "$(id -u)" != 0 ] || fail 'Run the rehearsal as an unprivileged user.'
[ -f vendor/autoload.php ] || fail 'The Laravel dependencies must already be installed.'

if [ -z "${MYSQL_BIN_DIR:-}" ]; then
    mysqld=$(command -v mysqld) || fail 'MySQL 8.4 binaries are required.'
    MYSQL_BIN_DIR=$(dirname "$mysqld")
fi
for binary in mysqld mysql mysqladmin mysqldump; do
    [ -x "$MYSQL_BIN_DIR/$binary" ] || fail "Missing MySQL binary: $binary"
done
env -i PATH="$PATH" "$MYSQL_BIN_DIR/mysqld" --no-defaults --version | grep -q 'Ver 8\.4\.' ||
    fail 'Expected MySQL 8.4. Set MYSQL_BIN_DIR to its bin directory.'
php_bin=$(command -v php) || fail 'PHP is required.'
"$php_bin" -r 'exit(extension_loaded("pdo_mysql") ? 0 : 1);' || fail 'PHP requires PDO MySQL.'

umask 077
rehearsal_key=$("$php_bin" -r 'echo "base64:".base64_encode(random_bytes(32));')
scratch=$(mktemp -d /tmp/admin-kit-restore.XXXXXX)
server=
worker=
cleanup() {
    if [ -n "$worker" ]; then
        kill -KILL "$worker" 2>/dev/null || :
        wait "$worker" 2>/dev/null || :
    fi
    if [ -n "$server" ]; then
        kill "$server" 2>/dev/null || :
        remaining=5
        while kill -0 "$server" 2>/dev/null && [ "$remaining" -gt 0 ]; do
            sleep 1
            remaining=$((remaining - 1))
        done
        kill -KILL "$server" 2>/dev/null || :
        wait "$server" 2>/dev/null || :
    fi
    rm -rf "$scratch"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
mkdir -p "$scratch/data" "$scratch/storage/logs" "$scratch/storage/framework/cache/data"

# Bound each stage without relying on GNU timeout. Keep command output private.
run() {
    stage=$1
    shift
    "$@" <&3 2>>"$scratch/diagnostics" &
    worker=$!
    remaining=120
    while kill -0 "$worker" 2>/dev/null && [ "$remaining" -gt 0 ]; do
        sleep 1
        remaining=$((remaining - 1))
    done
    if kill -0 "$worker" 2>/dev/null; then
        fail "$stage timed out."
    fi
    if wait "$worker"; then
        worker=
    else
        worker=
        fail "$stage failed."
    fi
} 3<&0

mysql_root() {
    run 'MySQL statement' env -i HOME="$scratch" TMPDIR="$scratch" PATH="$PATH" \
        "$MYSQL_BIN_DIR/mysql" --no-defaults --no-login-paths --protocol=socket \
        --host=localhost --socket="$scratch/mysql.sock" --user=root --skip-reconnect "$@"
}
dump() {
    run 'Schema dump' env -i HOME="$scratch" TMPDIR="$scratch" PATH="$PATH" \
        "$MYSQL_BIN_DIR/mysqldump" --no-defaults --no-login-paths --protocol=socket \
        --host=localhost --socket="$scratch/mysql.sock" --user=root --single-transaction \
        --no-tablespaces --set-gtid-purged=OFF --skip-comments --order-by-primary "$1"
}
laravel() {
    schema=$1
    shift
    run 'Laravel rehearsal' env -i HOME="$scratch" TMPDIR="$scratch" PATH="$PATH" \
        APP_ENV=testing APP_DEBUG=false APP_KEY="$rehearsal_key" \
        APP_CONFIG_CACHE="$scratch/config.php" APP_ROUTES_CACHE="$scratch/routes.php" \
        APP_EVENTS_CACHE="$scratch/events.php" APP_PACKAGES_CACHE="$scratch/packages.php" \
        APP_SERVICES_CACHE="$scratch/services.php" LARAVEL_STORAGE_PATH="$scratch/storage" \
        DB_CONNECTION=mysql DB_HOST=localhost DB_SOCKET="$scratch/mysql.sock" DB_DATABASE="$schema" \
        DB_USERNAME=root SESSION_DRIVER=database CACHE_STORE=array QUEUE_CONNECTION=sync MAIL_MAILER=array \
        "$php_bin" "$@" >>"$scratch/diagnostics"
}

run 'MySQL initialization' env -i HOME="$scratch" TMPDIR="$scratch" PATH="$PATH" \
    "$MYSQL_BIN_DIR/mysqld" --no-defaults --initialize-insecure --datadir="$scratch/data" \
    --tmpdir="$scratch" --skip-networking --mysqlx=OFF --log-error="$scratch/mysql.log" >>"$scratch/diagnostics"
env -i HOME="$scratch" TMPDIR="$scratch" PATH="$PATH" \
    "$MYSQL_BIN_DIR/mysqld" --no-defaults --datadir="$scratch/data" --tmpdir="$scratch" --socket="$scratch/mysql.sock" \
    --pid-file="$scratch/mysql.pid" --skip-networking --mysqlx=OFF --performance-schema=OFF \
    --innodb-buffer-pool-size=64M --log-error="$scratch/mysql.log" >>"$scratch/diagnostics" 2>&1 &
server=$!
run 'MySQL readiness check' env -i HOME="$scratch" TMPDIR="$scratch" PATH="$PATH" \
    "$MYSQL_BIN_DIR/mysqladmin" --no-defaults --no-login-paths --protocol=socket \
    --host=localhost --socket="$scratch/mysql.sock" --user=root --wait=12 ping >>"$scratch/diagnostics"
mysql_root -e 'CREATE DATABASE scratch_source CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;' \
    >>"$scratch/diagnostics"

cat > "$scratch/fixture.php" <<'PHP'
<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$credentials = ['email' => 'restore-admin@example.test', 'password' => 'restore-rehearsal-fixture-only'];
$db = Illuminate\Support\Facades\DB::class;
$guard = Illuminate\Support\Facades\Auth::guard('web');
$passwordBroker = Illuminate\Support\Facades\Password::broker();
$phase = $argv[1];

if ($phase === 'seed') {
    $admin = new App\Models\User(['name' => 'Restore Admin', ...$credentials]);
    $admin->is_admin = true;
    $admin->setRememberToken(bin2hex(random_bytes(30)));
    $admin->saveOrFail();
    $db::table('sessions')->insert([
        'id' => bin2hex(random_bytes(20)), 'user_id' => $admin->id,
        'payload' => base64_encode(serialize([])), 'last_activity' => time(),
    ]);
    $passwordBroker->createToken($admin);
    $target = App\Models\User::query()->create([
        'name' => 'Restore Target',
        'email' => 'restore-target@example.test',
        'password' => $credentials['password'],
    ]);
    App\Platform\Installation\InstallationState::create(config('permission.teams'));
    $app->make(Database\Seeders\PermissionCatalogSeeder::class)->run();
    $db::table('user_preferences')->insert([
        'user_id' => $admin->id, 'locale' => 'id', 'theme' => 'dark',
    ]);
    $app->make(App\Actions\Users\ChangeUserStatus::class)->handle($admin->id, $target->id, true, 'restore-rehearsal');
    exit;
}

if ($phase === 'purge-restored-access') {
    // This branch is for the rehearsal only. Check the actual connected schema.
    if ($db::selectOne('SELECT DATABASE() AS active_schema')->active_schema !== 'scratch_restore') {
        exit(1);
    }
    $db::transaction(function () use ($db): void {
        if ($db::table('sessions')->count() !== 1
            || $db::table('password_reset_tokens')->count() !== 1
            || App\Models\User::query()->whereNotNull('remember_token')->count() !== 1) {
            throw new RuntimeException('Missing disposable access fixtures.');
        }

        $db::table('sessions')->delete();
        $db::table('password_reset_tokens')->delete();
        App\Models\User::query()->whereNotNull('remember_token')->update(['remember_token' => null]);
    });
    exit($db::table('sessions')->doesntExist()
        && $db::table('password_reset_tokens')->doesntExist()
        && App\Models\User::query()->whereNotNull('remember_token')->doesntExist() ? 0 : 1);
}

$migrations = array_map(fn ($file) => basename($file, '.php'), glob('database/migrations/*.php'));
$legacy = array_map(fn ($file) => basename($file, '.php'), glob('database/legacy-migrations/*.php'));
$actual = $db::table('migrations')->orderBy('migration')->pluck('migration')->all();
$adopted = [...$legacy, ...$migrations];
sort($adopted);
if ($migrations === [] || ($actual !== $migrations && $actual !== $adopted)
    || ! $guard->once($credentials) || ! $guard->user()->can('access-admin')) {
    exit(1);
}

$admin = $guard->user();
$target = App\Models\User::query()->where('email', 'restore-target@example.test')->firstOrFail();
$installation = App\Platform\Installation\InstallationState::read();
exit($admin->name === 'Restore Admin' && $target->is_disabled
    && $db::table('user_preferences')->where('user_id', $admin->id)->where('locale', 'id')->where('theme', 'dark')->exists()
    && $installation?->permission_teams === config('permission.teams') && $installation->permission_catalog_ready_at !== null
    && $db::table('audit_log')->where('event', 'user_status_changed')->where('causer_id', $admin->id)->where('subject_id', $target->id)
        ->where('attribute_changes->old->is_disabled', false)->where('attribute_changes->attributes->is_disabled', true)
        ->where('properties->request_id', 'restore-rehearsal')->whereNotNull('created_at')->exists() ? 0 : 1);
PHP

laravel scratch_source artisan migrate --no-interaction
laravel scratch_source "$scratch/fixture.php" seed
dump scratch_source > "$scratch/source.sql"
# A positional database dump should never select or create a database.
if grep -Eiq '^[[:space:]]*(/\*![0-9]+[[:space:]]*)?((CREATE|DROP|ALTER)[[:space:]]+(DATABASE|SCHEMA)|USE)[[:space:]]' "$scratch/source.sql"; then
    fail 'The dump contains a database-level directive.'
else
    [ "$?" -eq 1 ] || fail 'The dump could not be checked.'
fi

mysql_root >>"$scratch/diagnostics" <<'SQL'
CREATE DATABASE scratch_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'restore_import'@'localhost';
GRANT ALL PRIVILEGES ON `scratch\_restore`.* TO 'restore_import'@'localhost';
SQL
run 'Schema import' env -i HOME="$scratch" TMPDIR="$scratch" PATH="$PATH" \
    "$MYSQL_BIN_DIR/mysql" --no-defaults --no-login-paths --protocol=socket \
    --host=localhost --socket="$scratch/mysql.sock" --user=restore_import --skip-reconnect \
    --binary-mode --local-infile=0 scratch_restore <"$scratch/source.sql" >>"$scratch/diagnostics"

dump scratch_restore > "$scratch/restored.sql"
# SHOW CREATE TABLE can emit an explicit charset on restored column definitions.
# This collation already implies utf8mb4. Normalize only that spelling on DDL
# column lines; data, other charset/collation combinations and directives stay intact.
canonical_dump() {
    sed '/^  `/s/ CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci/ COLLATE utf8mb4_unicode_ci/' "$1"
}
canonical_dump "$scratch/source.sql" > "$scratch/source-canonical.sql"
canonical_dump "$scratch/restored.sql" > "$scratch/restored-canonical.sql"
cmp -s "$scratch/source-canonical.sql" "$scratch/restored-canonical.sql" ||
    fail 'The restored schema or data differs from the dump.'
laravel scratch_restore "$scratch/fixture.php" purge-restored-access
laravel scratch_restore "$scratch/fixture.php" verify
dump scratch_source > "$scratch/source-after.sql"
cmp -s "$scratch/source.sql" "$scratch/source-after.sql" || fail 'The source changed during the rehearsal.'
printf 'MySQL restore verified: migrations, accounts, preferences, status audit, removal of archived access records, fresh admin authentication and unchanged source.\n'
