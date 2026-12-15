<?php

namespace Tests\Feature\Api\V1\Portal;

use App\Models\User;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class PortalSettingsTest extends TestCase
{
    private const PATH = '/api/v1/settings';

    private const PASSWORD = 'Fictional settings operator password';

    public function createApplication()
    {
        $app = require Application::inferBasePath().'/bootstrap/app.php';
        $app->afterBootstrapping(LoadConfiguration::class, function ($app): void {
            $app['config']->set('auth.access.role_definitions_allowed', true);
        });
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    public function test_guest_and_non_admin_cannot_read_or_modify_settings(): void
    {
        $this->install();
        $this->getJson(self::PATH)->assertUnauthorized();
        $this->actingAs(User::factory()->create())->getJson(self::PATH)->assertForbidden();
        $this->patchJson(self::PATH, ['settings' => ['role_definitions' => false], 'password' => self::PASSWORD])
            ->assertForbidden();
    }

    public function test_only_verified_admin_can_save_and_pause_a_feature_within_the_ceiling(): void
    {
        $admin = $this->install();
        $this->actingAs($admin)->getJson(self::PATH)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.settings.role_definitions.enabled', true)
            ->assertJsonPath('data.settings.role_assignments.available', false)
            ->assertJsonPath('data.settings.role_assignments.enabled', false)
            ->assertJsonPath('data.settings.role_definitions.labels.en.name', 'Custom role definitions')
            ->assertJsonPath('data.settings.role_definitions.labels.id.name', 'Definisi peran khusus')
            ->assertJsonPath('data.settings.role_definitions.labels.id.description', 'Izinkan administrator membuat dan mengedit kumpulan izin khusus.');
        $this->getJson('/api/v1/access/roles')->assertOk();
        $this->patchJson(self::PATH, ['settings' => ['unknown' => true], 'password' => self::PASSWORD])
            ->assertUnprocessable()->assertJsonValidationErrors('settings');
        $this->patchJson(self::PATH, ['settings' => ['role_definitions' => '0'], 'password' => self::PASSWORD])
            ->assertUnprocessable()->assertJsonValidationErrors('settings.role_definitions');
        $this->patchJson(self::PATH, ['settings' => ['role_assignments' => true], 'password' => self::PASSWORD])
            ->assertForbidden();

        $form = ['settings' => ['role_definitions' => false], 'password' => self::PASSWORD];
        $this->patchJson(self::PATH, array_replace($form, ['password' => 'wrong']))->assertUnprocessable()
            ->assertJsonValidationErrors('password');
        $this->assertDatabaseCount('portal_settings_audits', 0);
        $this->patchJson(self::PATH, $form)->assertOk()->assertJsonPath('data.settings.role_definitions.enabled', false);
        $this->getJson('/api/v1/access/roles')->assertNotFound();
        $this->patchJson(self::PATH, $form)->assertOk();
        $this->artisan('sync:settings')->assertSuccessful();
        $this->getJson(self::PATH)->assertJsonPath('data.settings.role_definitions.enabled', false);
        $this->assertDatabaseCount('portal_settings_audits', 1);
        $this->assertDatabaseHas('portal_settings_audits', [
            'actor_id' => $admin->id, 'setting' => 'role_definitions', 'previous' => true, 'current' => false,
        ]);
    }

    public function test_mutation_checks_csrf_origin_and_authenticator_without_downgrading_proof(): void
    {
        $admin = $this->install();
        $this->actingAs($admin);
        $form = ['settings' => ['role_definitions' => false], 'password' => self::PASSWORD];
        $xsrf = $this->getJson('/api/v1/auth/csrf')->assertNoContent()->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');
        $this->patchJson(self::PATH, $form)->assertStatus(419);
        $this->patchJson(self::PATH, $form, ['X-XSRF-TOKEN' => $xsrf, 'Origin' => 'https://other.example.test'])
            ->assertForbidden();
        $admin->forceFill(['two_factor_secret' => 'incomplete'])->save();
        $this->getJson(self::PATH)->assertJsonPath('data.requires_totp', true);
        $this->patchJson(self::PATH, $form, ['X-XSRF-TOKEN' => $xsrf])
            ->assertUnprocessable()->assertJsonValidationErrors('totp_code');
        $this->assertDatabaseCount('portal_settings_audits', 0);
    }

    private function install(): User
    {
        config(['permission.teams' => false]);
        $this->artisan('migrate')->assertSuccessful();
        DB::table('first_admin_claims')->insert(['id' => 1, 'permission_teams' => false]);
        $admin = User::factory()->create(['is_admin' => true, 'password' => self::PASSWORD]);
        $this->seed(PermissionCatalogSeeder::class);

        return $admin->refresh();
    }
}
