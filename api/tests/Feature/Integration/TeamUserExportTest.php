<?php

namespace Tests\Feature\Integration;

use App\Http\Controllers\Api\V1\Users\ExportTeamUsers;
use App\Http\Middleware\ResolveTeamContext;
use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
use App\Support\SpreadsheetXlsx;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Spatie\Activitylog\Models\Activity;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;
use ZipArchive;

final class TeamUserExportTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_export_requires_team_grants_and_contains_only_safe_team_member_fields(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        InstallationState::create(true);
        InstallationState::markCatalogReady(now('UTC')->toDateTimeString());
        $design = $this->insertTeamFixture(['slug' => 'design', 'name' => 'Design']);
        $support = $this->insertTeamFixture(['slug' => 'support', 'name' => 'Support']);
        $other = $this->insertTeamFixture(['slug' => 'other', 'name' => 'Other']);
        $actor = User::factory()->create(['name' => 'Zebra Actor', 'is_admin' => false]);
        $designer = User::factory()->create(['name' => '=Design', 'email' => 'designer@example.test', 'is_disabled' => true]);
        $supporter = User::factory()->create(['name' => 'Hidden Support', 'email' => 'supporter@example.test', 'is_admin' => true]);
        DB::table('team_memberships')->insert([
            ['team_id' => $design, 'user_id' => $actor->id],
            ['team_id' => $design, 'user_id' => $designer->id],
            ['team_id' => $support, 'user_id' => $actor->id],
            ['team_id' => $support, 'user_id' => $supporter->id],
        ]);

        $enter = Permission::findOrCreate(PermissionCatalog::ACCESS, 'web');
        $read = Permission::findOrCreate(PermissionCatalog::READ_USERS, 'web');
        $export = Permission::findOrCreate(PermissionCatalog::EXPORT_USERS, 'web');
        foreach ([$design, $support] as $teamId) {
            $role = Role::create(['team_id' => $teamId, 'name' => 'editor', 'guard_name' => 'web']);
            $role->givePermissionTo($enter, $read);
            if ($teamId === $design) {
                $role->givePermissionTo($export);
            }
            DB::table('model_has_roles')->insert([
                'team_id' => $teamId, 'role_id' => $role->id, 'model_id' => $actor->id, 'model_type' => $actor->getMorphClass(),
            ]);
        }

        Route::get('/api/fixture/teams/{team}/users/export', ExportTeamUsers::class)->middleware(ResolveTeamContext::class);
        $url = "/api/fixture/teams/{$design}/users/export";
        $this->getJson($url)->assertUnauthorized();
        $this->actingAs($actor);
        $this->travelTo(now('UTC')->setDate(2026, 12, 16)->setTime(1, 2, 3));
        $response = $this->get($url)->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertDownload("team-{$design}-users-20261216T010203Z.csv")
            ->assertStreamedContent("Name\r\n'=Design\r\n\"Zebra Actor\"\r\n");

        $activity = Activity::query()->where('event', ActivityRecorder::DIRECTORY_EXPORTED)->sole();
        $this->assertSame(['request_id' => $response->headers->get('X-Request-ID')], $activity->properties->all());
        $this->assertSame($design, $activity->team_id);
        $this->get($url.'?q=designer')->assertOk()->assertStreamedContent("Name\r\n'=Design\r\n");
        $this->get($url.'?q=supporter&page=invalid')->assertOk()->assertStreamedContent("Name\r\n");
        $this->get($url.'?status=active')->assertOk()->assertStreamedContent("Name\r\n\"Zebra Actor\"\r\n");
        $this->get($url.'?sort=name_desc')->assertOk()->assertStreamedContent("Name\r\n\"Zebra Actor\"\r\n'=Design\r\n");
        $this->getJson($url.'?format=pdf')->assertUnprocessable()->assertJsonValidationErrors('format');
        $xlsx = $this->get($url.'?format=xlsx&status=disabled')->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeader('Content-Type', SpreadsheetXlsx::CONTENT_TYPE)
            ->assertDownload("team-{$design}-users-20261216T010203Z.xlsx");
        $path = tempnam(sys_get_temp_dir(), 'team-xlsx-');
        $this->assertNotFalse($path);
        $zip = new ZipArchive;
        try {
            file_put_contents($path, $xlsx->streamedContent());
            $this->assertTrue($zip->open($path));
            $sheet = $zip->getFromName('xl/worksheets/sheet1.xml');
            $zip->close();
            $this->assertIsString($sheet);
            $this->assertStringContainsString('>Name</t>', $sheet);
            $this->assertStringContainsString('>=Design</t>', $sheet);
            $this->assertStringNotContainsString('<f', $sheet);
            $this->assertStringNotContainsString('example.test', $sheet);
            $this->assertStringNotContainsString('Actor', $sheet);
            $this->assertStringNotContainsString('Support', $sheet);
        } finally {
            unlink($path);
        }
        $this->getJson("/api/fixture/teams/{$support}/users/export?format=xlsx")->assertForbidden()->assertHeaderMissing('Content-Disposition');
        foreach (['pending', ''] as $status) {
            $this->getJson($url.'?status='.$status)->assertUnprocessable()->assertHeaderMissing('Content-Disposition')
                ->assertJsonValidationErrors('status');
        }
        $this->getJson($url.'?status%5B%5D=active')->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->getJson("/api/fixture/teams/{$support}/users/export?status=active")->assertForbidden();
        $this->getJson("/api/fixture/teams/{$support}/users/export?status=invalid")->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->getJson("/api/fixture/teams/{$support}/users/export")->assertForbidden()->assertHeaderMissing('Content-Disposition');
        $this->getJson("/api/fixture/teams/{$other}/users/export")->assertNotFound();

        foreach (array_chunk(range(1, 999), 100) as $batch) {
            DB::table('users')->insert(array_map(static fn (int $index): array => [
                'id' => (string) Str::uuid7(),
                'name' => 'Team Export Sample',
                'email' => "team-export-{$index}@example.test",
                'password' => 'unused-test-fixture',
            ], $batch));
        }
        $samples = DB::table('users')->where('name', 'Team Export Sample')->pluck('id')->all();
        foreach (array_chunk($samples, 100) as $batch) {
            DB::table('team_memberships')->insert(array_map(static fn (string $userId): array => [
                'team_id' => $design,
                'user_id' => $userId,
            ], $batch));
        }

        $this->getJson($url)->assertUnprocessable()->assertJsonValidationErrors('export')->assertHeaderMissing('Content-Disposition');
        $this->get($url.'?q=Team+Export+Sample')->assertOk()->assertStreamedContent("Name\r\n".str_repeat("\"Team Export Sample\"\r\n", 999));

        DB::table('teams')->where('id', $design)->update(['archived_at' => now()]);
        $this->getJson($url)->assertNotFound()->assertHeaderMissing('Content-Disposition');
    }
}
