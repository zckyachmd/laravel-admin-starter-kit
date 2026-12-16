<?php

namespace Tests\Feature\Api\V1\Users;

use App\Models\User;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use App\Support\SpreadsheetXlsx;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Tests\TestCase;

class UserExportTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/users/export';

    public function test_only_enabled_admins_can_download_from_the_same_origin(): void
    {
        $this->get(self::PATH)->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');

        $member = User::factory()->create();
        $disabledAdmin = User::factory()->create(['is_admin' => true, 'is_disabled' => true]);
        $admin = $this->createPortalAdmin();

        $this->actingAs($member, 'web')->get(self::PATH)->assertForbidden();
        $this->actingAs($disabledAdmin, 'web')->get(self::PATH)->assertForbidden();

        $this->actingAs($admin, 'web');
        foreach (['same-site', 'cross-site'] as $site) {
            $this->get(self::PATH, ['Sec-Fetch-Site' => $site])->assertForbidden();
        }

        $this->travelTo(now('UTC')->setDate(2026, 12, 15)->setTime(1, 2, 3));
        $this->get(self::PATH.'?q=absent', ['Accept' => 'text/csv', 'Sec-Fetch-Site' => 'same-origin'])
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeader('Content-Type', 'text/csv; charset=UTF-8')
            ->assertDownload('users-20261215T010203Z.csv')
            ->assertStreamedContent("Name,Role,Status\r\n");
    }

    public function test_csv_has_only_safe_display_fields_and_shares_directory_filters_and_order(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Zoe', 'email' => 'zoe@example.test', 'username' => 'zoe']);
        User::factory()->create(['name' => "Zz Éva, \"Example\"\nRow", 'email' => 'match%_!@example.test', 'is_disabled' => true]);
        User::factory()->create(['name' => 'Alex', 'email' => 'first@example.test', 'is_disabled' => true]);
        User::factory()->create(['name' => 'Alex', 'email' => 'second@example.test']);
        User::factory()->create(['name' => 'Other', 'email' => 'matchabc@example.test', 'is_disabled' => true]);
        User::factory()->create(['name' => ' =Example', 'email' => 'formula-fixture@example.test']);

        $this->actingAs($admin, 'web')->get(self::PATH)
            ->assertOk()
            ->assertStreamedContent("Name,Role,Status\r\n\"' =Example\",,Active\r\nAlex,,Disabled\r\nAlex,,Active\r\nOther,,Disabled\r\nZoe,super-admin,Active\r\n\"Zz Éva, \"\"Example\"\"\nRow\",,Disabled\r\n");

        $search = http_build_query(['q' => ' MATCH%_! ', 'status' => 'disabled']);
        $this->get(self::PATH.'?'.$search)->assertOk()
            ->assertStreamedContent("Name,Role,Status\r\n\"Zz Éva, \"\"Example\"\"\nRow\",,Disabled\r\n");

        $this->get(self::PATH.'?q=Alex&status=active')->assertOk()
            ->assertStreamedContent("Name,Role,Status\r\nAlex,,Active\r\n");
    }

    public function test_export_uses_the_same_real_platform_role_as_the_directory(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Zoe']);
        $flagOnly = User::factory()->create(['name' => 'Flag', 'is_admin' => true]);
        $appAdmin = User::factory()->create(['name' => 'App', 'is_admin' => false]);
        DB::transaction(fn () => app(PortalPermissions::class)->grant($appAdmin, PlatformRoles::APP_ADMIN));

        $this->actingAs($admin, 'web')->getJson('/api/v1/users')
            ->assertOk()->assertJsonFragment(['id' => $appAdmin->id, 'platform_role' => 'app-admin'])
            ->assertJsonFragment(['id' => $flagOnly->id, 'platform_role' => null]);
        $this->get(self::PATH)->assertOk()
            ->assertStreamedContent("Name,Role,Status\r\nApp,app-admin,Active\r\nFlag,,Active\r\nZoe,super-admin,Active\r\n");
    }

    public function test_export_does_not_mix_account_state_with_a_later_role_assignment(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Other']);
        $account = User::factory()->create(['name' => 'Snapshot']);
        $this->actingAs($admin, 'web');
        $committed = false;
        // Run an atomic change after the export SELECT has fetched the rows,
        // but before a subsequent SELECT could fetch a newer role.
        DB::listen(static function (QueryExecuted $query) use ($account, &$committed): void {
            $sql = strtolower(str_replace(['"', '`'], '', $query->sql));
            if ($committed || ! str_contains($sql, 'from users') || ! str_contains($sql, 'limit 1001')) {
                return;
            }

            $committed = true;
            DB::transaction(static function () use ($account): void {
                app(PortalPermissions::class)->grant($account, PlatformRoles::APP_ADMIN);
                DB::table('users')->where('id', $account->id)->update(['is_disabled' => true]);
            });
        });

        $this->get(self::PATH.'?q=Snapshot')
            ->assertOk()
            ->assertStreamedContent("Name,Role,Status\r\nSnapshot,,Active\r\n");
        $this->assertTrue($committed);
        $this->get(self::PATH.'?q=Snapshot')
            ->assertOk()
            ->assertStreamedContent("Name,Role,Status\r\nSnapshot,app-admin,Disabled\r\n");
    }

    public function test_xlsx_is_a_real_workbook_of_literal_cells_with_no_identity_details(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Zoe']);
        $fixture = User::factory()->create(['name' => '=SAMPLE("&")', 'email' => 'private@example.test']);
        $response = $this->actingAs($admin, 'web')->get(self::PATH.'?format=xlsx&sort=name_desc&per_page=1')
            ->assertOk()->assertHeader('Content-Type', SpreadsheetXlsx::CONTENT_TYPE)
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->assertInstanceOf(BinaryFileResponse::class, $response->baseResponse);
        $path = $response->baseResponse->getFile()->getPathname();
        $zip = new \ZipArchive;

        try {
            $this->assertTrue($zip->open($path) === true);
            $this->assertNotFalse($zip->getFromName('[Content_Types].xml'));
            $sheet = $zip->getFromName('xl/worksheets/sheet1.xml');
            $zip->close();
            $this->assertIsString($sheet);
            $xml = simplexml_load_string($sheet);
            $this->assertNotFalse($xml);
            $this->assertSame(['Name', 'Zoe', $fixture->name], array_map(
                static fn (\SimpleXMLElement $row): string => (string) $row->c[0]->is->t,
                iterator_to_array($xml->sheetData->row, false),
            ));
            $this->assertStringContainsString('t="inlineStr"', $sheet);
            $this->assertStringNotContainsString('<f', $sheet);
            $this->assertStringNotContainsString('private@example.test', $sheet);
        } finally {
            unlink($path);
        }

        $this->get(self::PATH.'?format=ods')->assertUnprocessable()->assertJsonValidationErrors('format');
    }

    public function test_invalid_filters_return_json_without_an_attachment(): void
    {
        $admin = $this->createPortalAdmin();

        $this->actingAs($admin, 'web');
        foreach ([['q' => ['name'], 'field' => 'q'], ['q' => str_repeat('é', 101), 'field' => 'q'], ['status' => 'pending', 'field' => 'status']] as $case) {
            $field = $case['field'];
            unset($case['field']);

            $this->get(self::PATH.'?'.http_build_query($case), ['Accept' => 'text/csv'])
                ->assertUnprocessable()
                ->assertHeaderMissing('Content-Disposition')
                ->assertJsonValidationErrors($field);
        }
    }

    public function test_limit_allows_1000_matches_and_rejects_1001_before_streaming(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Zoe']);

        foreach (array_chunk(range(1, 999), 100) as $batch) {
            DB::table('users')->insert(array_map(static fn (int $i): array => [
                'name' => 'Sample',
                'email' => "sample{$i}@example.test",
                'password' => 'unused-test-fixture',
            ], $batch));
        }

        $this->actingAs($admin, 'web')->get(self::PATH)
            ->assertOk()
            ->assertStreamedContent("Name,Role,Status\r\n".str_repeat("Sample,,Active\r\n", 999)."Zoe,super-admin,Active\r\n");

        User::factory()->create(['name' => 'Extra', 'is_disabled' => true]);

        $this->get(self::PATH, ['Accept' => 'text/csv'])
            ->assertUnprocessable()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeaderMissing('Content-Disposition')
            ->assertJsonValidationErrors('export');

        $this->get(self::PATH.'?status=disabled')->assertOk()
            ->assertStreamedContent("Name,Role,Status\r\nExtra,,Disabled\r\n");
    }
}
