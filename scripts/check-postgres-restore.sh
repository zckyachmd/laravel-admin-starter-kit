#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/../api"
. ../scripts/lib/postgres-qa.sh
start_postgres_qa

export APP_KEY SESSION_DRIVER=database CACHE_STORE=array QUEUE_CONNECTION=sync MAIL_MAILER=array
APP_KEY=$(php -r 'echo "base64:".base64_encode(random_bytes(32));')

# The Docker service was created by this invocation; only it receives these commands.
sql() {
    docker exec "$pg_container" psql -X -v ON_ERROR_STOP=1 --username qa_admin --dbname admin_qa "$@"
}
laravel() {
    database=$1
    shift
    DB_DATABASE="$database" php "$@" >>"$scratch/diagnostics" 2>&1
}
digest() {
    docker exec "$pg_container" pg_dump --data-only --no-owner --no-acl \
        --restrict-key=StarterKitDisposableQa --username qa_admin "$1" >"$scratch/source-check.sql" || return 1
    shasum -a 256 "$scratch/source-check.sql"
}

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

if ($phase === 'source-intact') {
    exit($db::selectOne('SELECT current_database() AS active_schema')->active_schema === 'scratch_source'
        && $db::table('sessions')->count() === 1
        && $db::table('password_reset_tokens')->count() === 1
        && App\Models\User::query()->whereNotNull('remember_token')->count() === 1 ? 0 : 1);
}

if ($phase === 'purge-restored-access') {
    // This branch is for the rehearsal only. Check the actual connected schema.
    if ($db::selectOne('SELECT current_database() AS active_schema')->active_schema !== 'scratch_restore') {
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
$actual = $db::table('migrations')->orderBy('migration')->pluck('migration')->all();
if ($migrations === [] || $actual !== $migrations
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

sql -c 'CREATE DATABASE scratch_source'
sql -c 'CREATE DATABASE scratch_restore'
laravel scratch_source artisan migrate --no-interaction || fail 'Could not migrate the disposable source.'
laravel scratch_source "$scratch/fixture.php" seed || fail 'Could not seed the disposable source.'
before=$(digest scratch_source)
docker exec "$pg_container" pg_dump --format=custom --no-owner --no-acl \
    --username qa_admin scratch_source >"$scratch/source.dump"
test -s "$scratch/source.dump" || fail 'PostgreSQL dump is empty.'
docker exec -i "$pg_container" pg_restore --exit-on-error --single-transaction --no-owner --no-acl \
    --username qa_admin --dbname scratch_restore <"$scratch/source.dump" || fail 'PostgreSQL restore failed.'
laravel scratch_restore "$scratch/fixture.php" purge-restored-access || fail 'Restored access records could not be cleared.'
laravel scratch_restore "$scratch/fixture.php" verify || fail 'Restored account, schema or audit fixture is invalid.'
laravel scratch_source "$scratch/fixture.php" source-intact || fail 'The disposable source access fixtures changed.'
after=$(digest scratch_source)
test "$before" = "$after" || fail 'The disposable source changed during the rehearsal.'
printf '%s
' 'PostgreSQL restore verified: migration ledger, accounts, preferences, status audit, quarantined access artifacts and unchanged source.'
