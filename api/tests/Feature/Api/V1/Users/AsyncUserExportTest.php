<?php

namespace Tests\Feature\Api\V1\Users;

use App\Jobs\Users\PurgeUserDirectoryExport;
use App\Jobs\Users\WriteUserDirectoryExport;
use App\Models\User;
use App\Models\UserDirectoryExport;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;
use ZipArchive;

final class AsyncUserExportTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/users/exports';

    protected function setUp(): void
    {
        parent::setUp();
        config(['filesystems.disks.s3.bucket' => 'synthetic-export']);
        Storage::fake('s3');
    }

    /** @return array<string,string> */
    private function headers(User $actor): array
    {
        return ['X-Expected-Account' => $actor->id, 'X-CSRF-TOKEN' => 'export-fixture-csrf'];
    }

    private function queue(User $actor, array $filter): string
    {
        $response = $this->actingAs($actor, 'web')
            ->withSession(['_token' => 'export-fixture-csrf'])
            ->postJson(self::PATH, $filter, $this->headers($actor))
            ->assertAccepted()->assertJsonPath('data.status', 'queued');
        $this->assertMatchesRegularExpression('/^[a-f0-9]{32}$/', (string) $response->headers->get('X-Request-ID'));

        return $response->json('data.id');
    }

    public function test_request_is_durable_and_idempotent_before_one_private_ready_notification(): void
    {
        $owner = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();
        User::factory()->create([
            'name' => '=Synthetic',
            'email' => 'private@example.test',
        ]);

        $id = $this->queue($owner, ['q' => 'Synthetic', 'format' => 'csv', 'locale' => 'id']);
        $this->assertSame($id, $this->queue($owner, ['q' => ' Synthetic ', 'format' => 'csv', 'locale' => 'id']));
        $this->assertDatabaseCount('user_directory_exports', 1);
        $queue = Queue::connection('database');
        $this->assertSame(2, $queue->size('default'));
        $this->assertStringNotContainsString('Synthetic', DB::table('jobs')->orderBy('id')->value('payload'));
        $export = UserDirectoryExport::query()->findOrFail($id);
        $this->assertSame($export->expires_at->timestamp, (int) DB::table('jobs')->max('available_at'));
        $this->assertStringNotContainsString('Synthetic', $export->getRawOriginal('filters'));
        $this->getJson(self::PATH.'/'.$id.'/download')->assertConflict();

        $job = $queue->pop('default');
        $this->assertNotNull($job);
        $job->fire();
        $this->assertSame(1, $queue->size('default'));
        app()->call([(new WriteUserDirectoryExport($id)), 'handle']);
        $this->assertDatabaseCount('notifications', 1);
        Storage::disk('s3')->assertExists($export->objectKey());
        $this->getJson(self::PATH.'/'.$id)->assertOk()->assertJsonPath('data.status', 'ready')->assertJsonPath('data.row_count', 1);
        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonPath('data.0.id', $id)
            ->assertJsonPath('data.0.type', 'user_directory_export_ready')->assertJsonPath('data.0.format', 'csv');
        $this->get(self::PATH.'/'.$id.'/download')->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertDownload($export->filename())->assertStreamedContent("\xef\xbb\xbfNama,\"Peran aplikasi\",\"Status akun\"\r\n'=Synthetic,Pengguna,Aktif\r\n");
        $this->actingAs($other, 'web')->get(self::PATH.'/'.$id.'/download')->assertNotFound();
        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonCount(0, 'data');

        $export->refresh();
        $this->travelTo($export->expires_at->addSecond());
        $this->actingAs($owner, 'web')->get(self::PATH.'/'.$id.'/download')->assertGone();
        Storage::disk('s3')->assertExists($export->objectKey());
        $cleanup = $queue->pop('default');
        $this->assertNotNull($cleanup);
        $cleanup->fire();
        (new PurgeUserDirectoryExport($id))->handle();
        Storage::disk('s3')->assertMissing($export->objectKey());
        $this->assertDatabaseMissing('user_directory_exports', ['id' => $id]);
    }

    public function test_custom_csv_exports_only_the_selected_columns_in_submission_order(): void
    {
        $owner = $this->createPortalAdmin();
        User::factory()->create(['name' => 'Sample A', 'email' => 'private@example.test']);
        User::factory()->create(['name' => 'Sample Z', 'is_disabled' => true]);
        User::factory()->create(['name' => 'Outside match']);
        $columns = ['account_status', 'name'];
        $id = $this->queue($owner, ['q' => 'Sample', 'sort' => 'name_desc', 'columns' => $columns]);

        $export = UserDirectoryExport::query()->findOrFail($id);
        $this->assertSame($columns, $export->filters['columns']);
        $this->assertStringNotContainsString('account_status', $export->getRawOriginal('filters'));
        $this->assertStringNotContainsString('account_status', DB::table('jobs')->orderBy('id')->value('payload'));

        $job = Queue::connection('database')->pop('default');
        $this->assertNotNull($job);
        $job->fire();
        $this->getJson(self::PATH.'/'.$id)->assertOk()->assertJsonPath('data.row_count', 2);
        $this->get(self::PATH.'/'.$id.'/download')->assertOk()
            ->assertStreamedContent("\xef\xbb\xbf\"Account status\",Name\r\nDisabled,\"Sample Z\"\r\nActive,\"Sample A\"\r\n");
    }

    public function test_custom_xlsx_uses_requested_order_and_no_hidden_status_or_email(): void
    {
        $owner = $this->createPortalAdmin();
        User::factory()->create(['name' => '=Synthetic', 'email' => 'private@example.test', 'is_disabled' => true]);
        $id = $this->queue($owner, ['format' => 'xlsx', 'locale' => 'id', 'q' => 'Synthetic', 'columns' => ['application_role', 'name']]);
        app()->call([(new WriteUserDirectoryExport($id)), 'handle']);

        $record = UserDirectoryExport::query()->findOrFail($id);
        $this->get(self::PATH.'/'.$id.'/download')->assertOk()->assertDownload($record->filename());
        $zip = new ZipArchive;
        $this->assertTrue($zip->open(Storage::disk('s3')->path($record->objectKey())));
        $sheet = $zip->getFromName('xl/worksheets/sheet1.xml');
        $this->assertIsString($sheet);
        $this->assertSame(['Peran aplikasi', 'Nama', 'Pengguna', '=Synthetic'],
            array_values(array_map('strval', simplexml_load_string($sheet)->xpath('//*[local-name()="t"]'))));
        $this->assertStringNotContainsString('r="C1"', $sheet);
        $this->assertStringNotContainsString('private@example.test', $sheet);
        $this->assertStringNotContainsString('<f>', $sheet);
        $zip->close();
    }

    public function test_role_filter_and_opt_in_dates_are_shared_by_the_csv_job(): void
    {
        $owner = $this->createPortalAdmin(['name' => 'Fixture owner', 'last_login_at' => now()->subHour()]);
        $user = User::factory()->create(['name' => 'Fixture target', 'last_login_at' => null]);
        $id = $this->queue($owner, ['q' => 'Fixture', 'role' => 'user', 'columns' => ['name', 'last_login_at', 'created_at']]);
        $this->assertSame('user', UserDirectoryExport::query()->findOrFail($id)->filters['role']);
        $job = Queue::connection('database')->pop('default');
        $this->assertNotNull($job);
        $job->fire();
        $this->getJson(self::PATH.'/'.$id)->assertOk()->assertJsonPath('data.row_count', 1);
        $this->get(self::PATH.'/'.$id.'/download')->assertOk()->assertStreamedContent(
            "\xef\xbb\xbfName,\"Last login (Asia/Jakarta)\",\"Created (Asia/Jakarta)\"\r\n\"Fixture target\",,\"".$user->created_at->copy()->setTimezone('Asia/Jakarta')->format('Y-m-d H:i:s P')."\"\r\n",
        );
    }

    public function test_idempotency_uses_effective_columns_order_time_zone_and_owner(): void
    {
        config(['app.display_timezone' => 'Asia/Jakarta']);
        $owner = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();
        $legacy = ['name', 'application_role', 'account_status'];

        $first = $this->queue($owner, ['q' => ' target ']);
        $this->assertSame($first, $this->queue($owner, ['q' => 'target', 'format' => 'csv', 'sort' => 'name_asc', 'columns' => $legacy]));
        DB::table('user_preferences')->updateOrInsert(['user_id' => $owner->id], ['locale' => 'en', 'theme' => 'system', 'timezone' => 'Asia/Jakarta']);
        $this->assertSame($first, $this->queue($owner, ['q' => 'target']));
        $this->assertNotSame($first, $this->queue($other, ['q' => 'target']));

        DB::table('user_preferences')->where('user_id', $owner->id)->update(['timezone' => 'America/New_York']);
        $changedZone = $this->queue($owner, ['q' => 'target']);
        $this->assertNotSame($first, $changedZone);
        $this->assertNotSame($changedZone, $this->queue($owner, ['q' => 'target', 'columns' => array_reverse($legacy)]));
        $this->assertDatabaseCount('user_directory_exports', 4);
        $this->assertSame(8, Queue::connection('database')->size('default'));
        $this->assertDatabaseEmpty('notifications');
    }

    public function test_duplicate_received_while_worker_is_running_reuses_the_active_export(): void
    {
        $owner = $this->createPortalAdmin();
        User::factory()->create(['name' => 'In progress']);
        $id = $this->queue($owner, ['q' => 'In progress']);
        $repeatedId = null;
        $disk = Storage::disk('s3');
        $duringWrite = \Mockery::mock(FilesystemAdapter::class);
        $duringWrite->shouldReceive('writeStream')->once()->andReturnUsing(function ($path, $stream, $options) use ($owner, $disk, &$repeatedId): bool {
            $repeatedId = $this->queue($owner, ['q' => 'In progress']);

            return $disk->writeStream($path, $stream, $options);
        });
        Storage::set('s3', $duringWrite);
        try {
            app()->call([(new WriteUserDirectoryExport($id)), 'handle']);
        } finally {
            Storage::set('s3', $disk);
        }

        $this->assertSame($id, $repeatedId);
        $this->assertDatabaseCount('user_directory_exports', 1);
        $this->assertDatabaseCount('notifications', 1);
        $this->assertSame(2, Queue::connection('database')->size('default'));
    }

    public function test_timezone_is_frozen_and_xlsx_keeps_dst_offset_and_instant_order(): void
    {
        $owner = $this->createPortalAdmin();
        $early = User::factory()->create(['name' => 'DST early', 'last_login_at' => '2026-11-01 05:30:00']);
        User::factory()->create(['name' => 'DST late', 'last_login_at' => '2026-11-01 06:30:00']);
        DB::table('user_preferences')->updateOrInsert(['user_id' => $owner->id], ['locale' => 'en', 'theme' => 'system', 'timezone' => 'America/New_York']);
        $id = $this->queue($owner, ['q' => 'DST', 'format' => 'xlsx', 'columns' => ['name', 'last_login_at'], 'sort' => 'last_login_at_asc']);
        DB::table('user_preferences')->where('user_id', $owner->id)->update(['timezone' => 'UTC']);
        config(['app.display_timezone' => 'Asia/Tokyo']);
        app()->call([(new WriteUserDirectoryExport($id)), 'handle']);

        $record = UserDirectoryExport::query()->findOrFail($id);
        $this->assertSame('America/New_York', $record->filters['timezone']);
        $this->assertStringNotContainsString('America/New_York', $record->getRawOriginal('filters'));
        $this->assertSame('2026-11-01 05:30:00', $early->fresh()->getRawOriginal('last_login_at'));
        $zip = new ZipArchive;
        $this->assertTrue($zip->open(Storage::disk('s3')->path($record->objectKey())));
        $sheet = $zip->getFromName('xl/worksheets/sheet1.xml');
        $this->assertIsString($sheet);
        $this->assertSame(['Name', 'Last login (America/New_York)', 'DST early', '2026-11-01 01:30:00 -04:00',
            'DST late', '2026-11-01 01:30:00 -05:00'],
            array_values(array_map('strval', simplexml_load_string($sheet)->xpath('//*[local-name()="t"]'))));
        $zip->close();
    }

    public function test_cleanup_storage_failure_preserves_retry_and_purged_file_is_unavailable(): void
    {
        $owner = $this->createPortalAdmin();
        $id = $this->queue($owner, []);
        $record = UserDirectoryExport::query()->findOrFail($id);
        $disk = Storage::disk('s3');
        $disk->put($record->objectKey(), 'synthetic export');
        $record->update(['status' => 'ready', 'expires_at' => now()->subSecond()]);
        $this->getJson(self::PATH.'/'.$id.'/download')->assertGone();

        $failing = \Mockery::mock(FilesystemAdapter::class);
        $failing->shouldReceive('delete')->twice()->with($record->objectKey())->andReturnFalse();
        Storage::set('s3', $failing);
        try {
            (new PurgeUserDirectoryExport($id))->handle();
            $this->fail('Expected object removal to fail safely.');
        } catch (RuntimeException $error) {
            $this->assertSame('Unable to remove a directory export.', $error->getMessage());
        }
        $this->artisan('users:purge-exports')->assertFailed();
        $this->assertDatabaseHas('user_directory_exports', ['id' => $id]);
        $disk->assertExists($record->objectKey());

        Storage::set('s3', $disk);
        $this->artisan('users:purge-exports')->assertSuccessful();
        $disk->assertMissing($record->objectKey());
        $this->assertDatabaseMissing('user_directory_exports', ['id' => $id]);
        $this->getJson(self::PATH.'/'.$id.'/download')->assertNotFound();
        $this->assertNotSame($id, $this->queue($owner, []));
    }

    public function test_export_preserves_selected_date_order_even_when_the_column_is_hidden(): void
    {
        $owner = $this->createPortalAdmin();
        User::factory()->create(['name' => 'Target No login', 'last_login_at' => null]);
        User::factory()->create(['name' => 'Target Latest', 'last_login_at' => '2026-12-17 09:00:00']);
        User::factory()->create(['name' => 'Target Oldest', 'last_login_at' => '2026-12-16 09:00:00']);
        $id = $this->queue($owner, ['q' => 'Target', 'sort' => 'last_login_at_asc', 'columns' => ['name']]);
        $job = Queue::connection('database')->pop('default');
        $this->assertNotNull($job);
        $job->fire();
        $this->get(self::PATH.'/'.$id.'/download')->assertOk()
            ->assertStreamedContent("\xef\xbb\xbfName\r\n\"Target Oldest\"\r\n\"Target Latest\"\r\n\"Target No login\"\r\n");
    }

    public function test_export_idempotency_respects_the_selected_columns_and_order(): void
    {
        $owner = $this->createPortalAdmin();
        $legacy = $this->queue($owner, []);
        $this->assertSame($legacy, $this->queue($owner, ['columns' => ['name', 'application_role', 'account_status']]));
        $first = $this->queue($owner, ['columns' => ['name', 'account_status']]);
        $second = $this->queue($owner, ['columns' => ['account_status', 'name']]);
        $this->assertCount(3, array_unique([$legacy, $first, $second]));
        $this->assertSame($second, $this->queue($owner, ['columns' => ['account_status', 'name']]));

        $this->postJson(self::PATH, ['columns' => ['name']], $this->headers($owner))->assertTooManyRequests();
        $this->assertDatabaseCount('user_directory_exports', 3);
    }

    /** @return array<string, array{mixed}> */
    public static function invalidColumns(): array
    {
        return [
            'empty' => [[]],
            'name missing' => [['account_status', 'application_role']],
            'duplicate' => [['name', 'account_status', 'name']],
            'too many' => [['name', 'application_role', 'account_status', 'name']],
            'email unsupported' => [['name', 'email']],
            'teams unsupported' => [['name', 'teams']],
            'security unsupported' => [['name', 'security']],
            'null' => [null],
            'scalar' => ['name'],
            'object' => [(object) ['0' => 'name']],
            'nested' => [['name', ['account_status']]],
            'nested object' => [['name', (object) ['value' => 'account_status']]],
            'padded value' => [['name', ' account_status ']],
        ];
    }

    #[DataProvider('invalidColumns')]
    public function test_invalid_column_lists_are_rejected_without_queueing(mixed $columns): void
    {
        $owner = $this->createPortalAdmin();
        $this->actingAs($owner, 'web')->withSession(['_token' => 'export-fixture-csrf'])
            ->postJson(self::PATH, ['columns' => $columns], $this->headers($owner))->assertUnprocessable();
        $this->assertDatabaseCount('user_directory_exports', 0);
        $this->assertDatabaseCount('jobs', 0);
    }

    public function test_queue_and_download_require_identity_and_current_access(): void
    {
        $owner = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();
        $this->actingAs($owner, 'web')->withSession(['_token' => 'export-fixture-csrf'])
            ->postJson(self::PATH, ['q' => 'Synthetic'], $this->headers($other))->assertConflict();
        $this->postJson(self::PATH, ['format' => 'bad'], $this->headers($owner))->assertUnprocessable();
        $this->postJson(self::PATH, ['q' => 'Synthetic'], $this->headers($owner) + ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();

        $id = $this->queue($owner, ['q' => 'missing fixture']);
        app()->call([(new WriteUserDirectoryExport($id)), 'handle']);
        $this->assertDatabaseHas('user_directory_exports', ['id' => $id, 'status' => 'failed', 'failure' => 'empty']);
        $this->assertDatabaseHas('notifications', ['id' => $id, 'type' => 'user_directory_export_failed']);
        $this->get(self::PATH.'/'.$id.'/download')->assertConflict();

        $id = $this->queue($owner, []);
        $owner->forceFill(['is_disabled' => true])->saveOrFail();
        app()->call([(new WriteUserDirectoryExport($id)), 'handle']);
        $this->assertDatabaseHas('user_directory_exports', ['id' => $id, 'status' => 'failed', 'failure' => 'unavailable']);
        $this->assertDatabaseMissing('notifications', ['id' => $id]);
        Storage::disk('s3')->assertMissing('exports/users/'.$id.'.csv');
    }

    public function test_xlsx_uses_literal_safe_cells_and_theme_presets_and_sweeper(): void
    {
        $owner = $this->createPortalAdmin();
        User::factory()->create(['name' => '=Synthetic', 'email' => 'private@example.test', 'requires_setup' => true]);
        $id = $this->queue($owner, ['format' => 'xlsx', 'locale' => 'id', 'q' => 'Synthetic']);
        app()->call([(new WriteUserDirectoryExport($id)), 'handle']);

        $record = UserDirectoryExport::query()->findOrFail($id);
        $zip = new ZipArchive;
        $this->assertTrue($zip->open(Storage::disk('s3')->path($record->objectKey())));
        $sheet = $zip->getFromName('xl/worksheets/sheet1.xml');
        $this->assertIsString($sheet);
        $this->assertStringContainsString('state="frozen"', $sheet);
        $this->assertStringContainsString('r="A2" s="2" t="inlineStr"', $sheet);
        $this->assertStringContainsString('=Synthetic', $sheet);
        $this->assertStringContainsString('Perlu penyiapan', $sheet);
        $this->assertStringNotContainsString('<f>', $sheet);
        $this->assertStringNotContainsString('private@example.test', $sheet);
        $this->assertStringContainsString('FF202024', $zip->getFromName('xl/styles.xml'));
        $this->assertStringContainsString('name="Pengguna"', $zip->getFromName('xl/workbook.xml'));
        $zip->close();

        $this->artisan('users:purge-exports')->assertSuccessful();
        Storage::disk('s3')->assertExists($record->objectKey());
        DB::table('user_directory_exports')->where('id', $id)->update(['expires_at' => now()->subSecond()]);
        $this->artisan('users:purge-exports')->assertSuccessful();
        Storage::disk('s3')->assertMissing($record->objectKey());
    }

    public function test_export_uses_one_snapshot_for_role_and_status_and_filters_unloaded_data(): void
    {
        $operator = $this->createPortalAdmin();
        $account = User::factory()->create(['name' => 'Snapshot only']);
        $changed = false;
        DB::listen(static function (QueryExecuted $query) use ($account, &$changed): void {
            $sql = strtolower(str_replace(['"', '\`'], '', $query->sql));
            if ($changed || ! str_contains($sql, 'from users') || ! str_contains($sql, 'limit 1001')) {
                return;
            }
            $changed = true;
            DB::transaction(static function () use ($account): void {
                app(PortalPermissions::class)->grant($account, PlatformRoles::APP_ADMIN);
                DB::table('users')->where('id', $account->id)->update(['is_disabled' => true]);
            });
        });

        $first = $this->queue($operator, ['q' => 'Snapshot only']);
        app()->call([(new WriteUserDirectoryExport($first)), 'handle']);
        $this->assertTrue($changed);
        $this->get(self::PATH.'/'.$first.'/download')->assertOk()
            ->assertStreamedContent("\xef\xbb\xbfName,\"Application role\",\"Account status\"\r\n\"Snapshot only\",User,Active\r\n");

        $second = $this->queue($operator, ['q' => 'Snapshot only']);
        app()->call([(new WriteUserDirectoryExport($second)), 'handle']);
        $this->get(self::PATH.'/'.$second.'/download')->assertOk()
            ->assertStreamedContent("\xef\xbb\xbfName,\"Application role\",\"Account status\"\r\n\"Snapshot only\",\"App Admin\",Disabled\r\n");
    }

    public function test_limit_rejects_more_than_one_thousand_matches_without_creating_a_file(): void
    {
        $operator = $this->createPortalAdmin(['name' => 'Fixture Admin']);
        foreach (array_chunk(range(1, 999), 100) as $batch) {
            DB::table('users')->insert(array_map(static fn (int $i): array => [
                'id' => (string) Str::uuid7(),
                'name' => 'Fixture', 'email' => "synthetic{$i}@example.test", 'password' => 'unused',
            ], $batch));
        }
        $first = $this->queue($operator, ['q' => 'Fixture']);
        app()->call([(new WriteUserDirectoryExport($first)), 'handle']);
        $this->getJson(self::PATH.'/'.$first)->assertOk()->assertJsonPath('data.row_count', 1000);
        User::factory()->create(['name' => 'Fixture extra']);
        $second = $this->queue($operator, ['q' => 'Fixture']);
        app()->call([(new WriteUserDirectoryExport($second)), 'handle']);
        $this->getJson(self::PATH.'/'.$second)->assertOk()->assertJsonPath('data.failure', 'limit');
        Storage::disk('s3')->assertMissing('exports/users/'.$second.'.csv');
    }
}
