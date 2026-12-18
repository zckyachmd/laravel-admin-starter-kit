<?php

namespace Tests\Feature\Integration;

use App\Jobs\Users\PurgeUserDirectoryExport;
use App\Models\Team;
use App\Models\User;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class UserTeamUuidMigrationTest extends TestCase
{
    private const PATH = 'database/migrations/2026_12_18_000003_convert_user_and_team_primary_keys_to_uuid.php';

    private const UUID7 = '/\A[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\z/';

    #[DataProvider('teamModes')]
    public function test_existing_identity_data_survives_conversion(bool $teams): void
    {
        $this->legacySchema($teams);
        DB::table('users')->insert(['id' => 10, 'name' => 'Synthetic user', 'email' => 'legacy@example.test', 'password' => 'not-used']);
        $role = DB::table('roles')->insertGetId(['name' => 'test-role', 'guard_name' => 'web'] + ($teams ? ['team_id' => 20] : []));
        DB::table('model_has_roles')->insert([
            'role_id' => $role, 'model_id' => 10, 'model_type' => User::class,
        ] + ($teams ? ['team_id' => 20] : []));
        DB::table('model_has_roles')->insert([
            'role_id' => $role, 'model_id' => $role, 'model_type' => Role::class,
        ] + ($teams ? ['team_id' => 20] : []));
        DB::table('account_email_verifications')->insert([
            'user_id' => 10, 'email' => 'pending@example.test', 'digest' => str_repeat('a', 64), 'identity_version' => str_repeat('b', 64),
            'expires_at' => now()->addDay(),
        ]);
        $credential = '{"credentialId":"fixture","userHandle":"legacy-handle","signCount":4}';
        DB::table('passkeys')->insert(['user_id' => 10, 'name' => 'Fixture key', 'credential_id' => 'fixture', 'credential' => $credential]);
        DB::table('sessions')->insert(['id' => 'fixture-session', 'user_id' => 10, 'payload' => 'opaque-session', 'last_activity' => 1]);
        if ($teams) {
            DB::table('teams')->insert(['id' => 20, 'name' => 'Synthetic team', 'slug' => 'synthetic-team']);
            DB::table('team_memberships')->insert(['user_id' => 10, 'team_id' => 20]);
        }
        $request = DB::table('user_access_requests')->insertGetId([
            'user_id' => 10, 'pending_user_id' => 10, 'reason' => 'test', 'requested_at' => now(),
            'scope_key' => $teams ? 20 : 0, 'team_id' => $teams ? 20 : null,
        ]);
        $audit = DB::table('audit_log')->insertGetId([
            'log_name' => 'test', 'description' => 'fixture', 'team_id' => $teams ? 20 : null,
            'causer_type' => User::class, 'causer_id' => 10,
            'subject_type' => $teams ? Team::class : User::class, 'subject_id' => $teams ? 20 : 99,
            'properties' => json_encode($teams ? ['team_id' => 20] : [], JSON_THROW_ON_ERROR),
        ]);
        $export = '00000000-0000-7000-8000-000000000001';
        DB::table('user_directory_exports')->insert([
            'id' => $export, 'user_id' => 10, 'format' => 'csv', 'status' => 'ready',
            'filters' => Crypt::encryptString(json_encode($teams ? ['team_id' => 20] : [], JSON_THROW_ON_ERROR)),
            'query_key' => 'fixture', 'request_id' => 'fixture', 'locale' => 'en', 'expires_at' => now()->addDay(),
        ]);

        $cleanup = Queue::connection('database')->later(now()->addDay(), new PurgeUserDirectoryExport($export), '', 'default');
        $payload = DB::table('jobs')->find($cleanup)->payload;

        $this->artisan('migrate', ['--path' => [self::PATH], '--force' => true])->assertSuccessful();
        $this->assertDatabaseHas('jobs', ['id' => $cleanup, 'payload' => $payload]);

        $user = DB::table('users')->value('id');
        $team = $teams ? DB::table('teams')->value('id') : null;
        $this->assertMatchesRegularExpression(self::UUID7, $user);
        $this->assertFalse(Schema::hasColumn('users', 'public_id'));
        $this->assertSame($user, DB::table('model_has_roles')->where('model_type', User::class)->value('model_id'));
        $this->assertSame((string) $role, DB::table('model_has_roles')->where('model_type', Role::class)->value('model_id'));
        $this->assertSame($user, DB::table('account_email_verifications')->value('user_id'));
        $this->assertSame($user, DB::table('passkeys')->value('user_id'));
        $this->assertSame($credential, DB::table('passkeys')->value('credential'));
        $this->assertSame($user, DB::table('sessions')->value('user_id'));
        $this->assertSame('opaque-session', DB::table('sessions')->value('payload'));
        if (DB::connection()->getDriverName() === 'pgsql') {
            $this->assertSame('uuid', Schema::getColumnType('users', 'id'));
            $this->assertSame('uuid', Schema::getColumnType('passkeys', 'user_id'));
            if ($teams) {
                $this->assertSame('uuid', Schema::getColumnType('teams', 'id'));
            }
        }
        $this->assertSame($user, DB::table('user_access_requests')->find($request)->pending_user_id);
        $this->assertSame($team ?? 'application', DB::table('user_access_requests')->find($request)->scope_key);
        $entry = DB::table('audit_log')->find($audit);
        $this->assertSame($user, $entry->causer_id);
        $this->assertMatchesRegularExpression(self::UUID7, $entry->subject_id);
        $this->assertSame($user, DB::table('user_directory_exports')->find($export)->user_id);
        if ($teams) {
            $this->assertMatchesRegularExpression(self::UUID7, $team);
            $this->assertFalse(Schema::hasColumn('teams', 'public_id'));
            $this->assertDatabaseHas('team_memberships', ['user_id' => $user, 'team_id' => $team]);
            $this->assertSame($team, $entry->subject_id);
            $this->assertSame($team, json_decode($entry->properties, true, flags: JSON_THROW_ON_ERROR)['team_id']);
            $filters = DB::table('user_directory_exports')->find($export)->filters;
            $this->assertSame($team, json_decode(Crypt::decryptString($filters), true, flags: JSON_THROW_ON_ERROR)['team_id']);
        } else {
            $this->assertNotSame($user, $entry->subject_id);
        }
        $this->assertTrue(Schema::hasIndex('user_access_requests', ['scope_key', 'pending_user_id'], 'unique'));
        $this->assertTrue(Schema::hasIndex('users', ['id'], 'primary'));
        try {
            DB::table('user_preferences')->insert([
                'user_id' => '00000000-0000-7000-8000-000000000002', 'locale' => 'en', 'theme' => 'system',
            ]);
            $this->fail('An invalid UUID relationship was accepted.');
        } catch (QueryException $error) {
            $this->assertStringContainsString('foreign key', strtolower($error->getMessage()));
        }
    }

    public function test_queue_preflight_preserves_old_schema_and_rows(): void
    {
        $this->legacySchema(true);
        DB::table('jobs')->insert(['queue' => 'default', 'payload' => '{}', 'attempts' => 0, 'available_at' => 1, 'created_at' => 1]);

        try {
            $this->artisan('migrate', ['--path' => [self::PATH], '--force' => true])->run();
            $this->fail('The cutover did not reject pending jobs.');
        } catch (RuntimeException $error) {
            $this->assertStringContainsString('Drain queued jobs', $error->getMessage());
        }
        $this->assertDatabaseCount('jobs', 1);
        $this->assertFalse(DB::table('migrations')->where('migration', basename(self::PATH, '.php'))->exists());
    }

    public function test_corrupt_export_filters_abort_without_leaving_partial_writes(): void
    {
        $this->legacySchema(true);
        DB::table('users')->insert(['id' => 10, 'name' => 'Synthetic user', 'email' => 'legacy@example.test', 'password' => 'not-used']);
        DB::table('teams')->insert(['id' => 20, 'name' => 'Synthetic team', 'slug' => 'synthetic-team']);
        $valid = '00000000-0000-7000-8000-000000000001';
        $broken = '00000000-0000-7000-8000-000000000002';
        $ciphertext = Crypt::encryptString('{"team_id":20}');
        $common = ['user_id' => 10, 'format' => 'csv', 'status' => 'ready', 'query_key' => 'fixture', 'request_id' => 'fixture', 'locale' => 'en', 'expires_at' => now()->addDay()];
        DB::table('user_directory_exports')->insert([
            ['id' => $valid, 'filters' => $ciphertext] + $common,
            ['id' => $broken, 'filters' => 'corrupt-encrypted-record'] + $common,
        ]);

        try {
            $this->artisan('migrate', ['--path' => [self::PATH], '--force' => true])->run();
            $this->fail('The cutover did not reject the corrupt encrypted record.');
        } catch (DecryptException) {
            $this->assertDatabaseHas('users', ['id' => 10]);
            $this->assertDatabaseHas('teams', ['id' => 20]);
            $this->assertSame($ciphertext, DB::table('user_directory_exports')->find($valid)->filters);
            $this->assertFalse(DB::table('migrations')->where('migration', basename(self::PATH, '.php'))->exists());
        }
    }

    private function legacySchema(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $files = collect(glob(database_path('migrations/*.php')) ?: [])
            ->filter(fn (string $name): bool => basename($name) < basename(self::PATH))
            ->map(fn (string $name): string => 'database/migrations/'.basename($name))->values()->all();
        $this->artisan('migrate:fresh', ['--path' => $files, '--force' => true])->assertSuccessful();
    }

    public static function teamModes(): array
    {
        return ['teams' => [true], 'instance only' => [false]];
    }
}
