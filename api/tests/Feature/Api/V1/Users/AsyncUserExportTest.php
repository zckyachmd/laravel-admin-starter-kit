<?php

namespace Tests\Feature\Api\V1\Users;

use App\Jobs\Users\PurgeUserDirectoryExport;
use App\Jobs\Users\WriteUserDirectoryExport;
use App\Models\User;
use App\Models\UserDirectoryExport;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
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
        return ['X-Expected-Account' => (string) $actor->id, 'X-CSRF-TOKEN' => 'export-fixture-csrf'];
    }

    private function queue(User $actor, array $filter): string
    {
        return $this->actingAs($actor, 'web')
            ->withSession(['_token' => 'export-fixture-csrf'])
            ->postJson(self::PATH, $filter, $this->headers($actor))
            ->assertAccepted()->assertJsonPath('data.status', 'queued')->json('data.id');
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
        $this->assertSame(2, Queue::connection('database')->size('default'));

        $export = UserDirectoryExport::query()->findOrFail($id);
        $this->assertStringNotContainsString('Synthetic', $export->getRawOriginal('filters'));
        $this->getJson(self::PATH.'/'.$id.'/download')->assertConflict();

        app()->call([(new WriteUserDirectoryExport($id)), 'handle']);
        app()->call([(new WriteUserDirectoryExport($id)), 'handle']);
        $this->assertDatabaseCount('notifications', 1);
        Storage::disk('s3')->assertExists($export->objectKey());
        $this->getJson(self::PATH.'/'.$id)->assertOk()->assertJsonPath('data.status', 'ready')->assertJsonPath('data.row_count', 1);
        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonPath('data.0.id', $id)
            ->assertJsonPath('data.0.type', 'user_directory_export_ready');
        $this->get(self::PATH.'/'.$id.'/download')->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertDownload($export->filename())->assertStreamedContent("\xef\xbb\xbfNama,\"Peran aplikasi\",\"Status akun\"\r\n'=Synthetic,Pengguna,Aktif\r\n");
        $this->actingAs($other, 'web')->get(self::PATH.'/'.$id.'/download')->assertNotFound();
        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonCount(0, 'data');

        $export->refresh();
        $this->travelTo($export->expires_at->addSecond());
        $this->actingAs($owner, 'web')->get(self::PATH.'/'.$id.'/download')->assertGone();
        Storage::disk('s3')->assertExists($export->objectKey());
        (new PurgeUserDirectoryExport($id))->handle();
        (new PurgeUserDirectoryExport($id))->handle();
        Storage::disk('s3')->assertMissing($export->objectKey());
        $this->assertDatabaseMissing('user_directory_exports', ['id' => $id]);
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
}
