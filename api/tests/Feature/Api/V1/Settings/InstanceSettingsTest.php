<?php

namespace Tests\Feature\Api\V1\Settings;

use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Activity\SettingsAudit;
use App\Platform\Installation\InstallationState;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Support\Facades\Schema;
use LogicException;
use Spatie\Activitylog\Actions\LogActivityAction;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\FreshPermissionSchema;
use Tests\Support\RequestsDirectoryExports;
use Tests\TestCase;

final class InstanceSettingsTest extends TestCase
{
    use FreshPermissionSchema;
    use RequestsDirectoryExports;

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
        $this->assertFalse(Schema::hasTable('portal_settings_audits'));
        $saved = $this->patchJson(self::PATH, $form)->assertOk()
            ->assertJsonPath('data.settings.role_definitions.enabled', false)
            ->assertJsonPath('data.settings.role_definitions.labels.en.name', 'Custom role definitions')
            ->assertJsonPath('data.settings.role_definitions.labels.id.name', 'Definisi peran khusus');
        $this->getJson('/api/v1/access/roles')->assertNotFound();
        $this->patchJson(self::PATH, $form)->assertOk();
        $this->artisan('sync:settings')->assertSuccessful();
        $this->getJson(self::PATH)->assertJsonPath('data.settings.role_definitions.enabled', false);
        $this->assertFalse(Schema::hasTable('portal_settings_audits'));
        $this->assertDatabaseCount('activity_log', 0);
        $audit = AuditLog::query()->where('event', SettingsAudit::PORTAL_SETTING_CHANGED)->sole();
        $this->assertSame(['request_id' => $saved->headers->get('X-Request-ID')], $audit->properties?->all());
        $this->assertSame(['old' => ['role_definitions' => true], 'attributes' => ['role_definitions' => false]], $audit->attribute_changes?->all());
        $this->getJson('/api/v1/audit-trail')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.actor_id', $admin->public_id)
            ->assertJsonPath('data.0.subject_user_id', null)->assertJsonPath('data.0.event', 'portal_setting_changed')
            ->assertJsonPath('data.0.field', 'role_definitions')
            ->assertJsonPath('data.0.before', true)->assertJsonPath('data.0.after', false)
            ->assertJsonMissingPath('data.0.request_id');
        $this->getJson('/api/v1/activity')->assertOk()->assertJsonCount(0, 'data');

        $this->putJson('/api/v1/account/preferences', ['web_push_enabled' => false, 'locale' => 'en', 'theme' => 'system'], ['X-Expected-Account' => $admin->public_id])
            ->assertOk();
        $this->getJson('/api/v1/audit-trail')->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.event', 'web_push_preference_changed')
            ->assertJsonPath('data.0.subject_user_id', $admin->public_id)
            ->assertJsonPath('data.1.event', 'portal_setting_changed');
        $this->assertDatabaseCount('activity_log', 0);
    }

    public function test_activity_and_audit_share_a_bounded_read_contract_without_mixing_records(): void
    {
        $admin = $this->install();
        $this->actingAs($admin);
        $this->travelTo(now('UTC')->setDate(2026, 12, 16)->setTime(7, 0));
        $this->postJson('/api/v1/activity/visits', ['module' => 'dashboard'])->assertNoContent();
        $this->postJson('/api/v1/activity/visits', ['module' => 'dashboard'])->assertNoContent();
        $this->travel(1)->seconds();
        $this->runDirectoryExport($this->requestDirectoryExport($admin)->assertAccepted()->json('data.id'));
        $this->travel(1)->seconds();
        $this->patchJson(self::PATH, [
            'settings' => ['role_definitions' => false], 'password' => self::PASSWORD,
        ])->assertOk();
        $this->travel(1)->seconds();
        $this->putJson('/api/v1/account/preferences', [
            'web_push_enabled' => false, 'locale' => 'id', 'theme' => 'dark',
        ], ['X-Expected-Account' => $admin->public_id])->assertOk();

        $this->assertDatabaseCount('activity_log', 2);
        $this->assertDatabaseCount('audit_log', 2);
        $this->assertFalse(Schema::hasTable('portal_settings_audits'));

        $this->getJson('/api/v1/activity?kind=actions')->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson([
                'data' => [[
                    'actor_id' => $admin->public_id, 'actor_name' => $admin->name,
                    'event' => 'user_directory_exported', 'occurred_at' => '2026-12-16T07:00:01Z',
                ]],
                'has_more' => false,
            ]);
        $this->getJson('/api/v1/activity?kind=visits')->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson([
                'data' => [[
                    'actor_id' => $admin->public_id, 'actor_name' => $admin->name, 'event' => 'module_visited',
                    'module' => 'dashboard', 'occurred_at' => '2026-12-16T07:00:00Z',
                ]],
                'has_more' => false,
            ]);
        $this->getJson('/api/v1/audit-trail')->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson([
                'data' => [[
                    'actor_id' => $admin->public_id, 'subject_user_id' => $admin->public_id,
                    'event' => 'web_push_preference_changed', 'field' => 'web_push_enabled',
                    'before' => true, 'after' => false, 'occurred_at' => '2026-12-16T07:00:03Z',
                ], [
                    'actor_id' => $admin->public_id, 'subject_user_id' => null,
                    'event' => 'portal_setting_changed', 'field' => 'role_definitions',
                    'before' => true, 'after' => false, 'occurred_at' => '2026-12-16T07:00:02Z',
                ]],
                'has_more' => false,
            ]);
    }

    public function test_setting_mutation_rolls_back_when_audit_cannot_be_saved(): void
    {
        $admin = $this->install();
        $this->mock(LogActivityAction::class)->shouldReceive('execute')->once()->andReturn(new Activity);
        $this->withoutExceptionHandling();

        try {
            $this->actingAs($admin)->patchJson(self::PATH, [
                'settings' => ['role_definitions' => false], 'password' => self::PASSWORD,
            ]);
            $this->fail('Settings change must not succeed without its audit record.');
        } catch (LogicException $exception) {
            $this->assertSame('Instance setting changed audit record was not written.', $exception->getMessage());
        }

        $this->getJson(self::PATH)->assertOk()->assertJsonPath('data.settings.role_definitions.enabled', true);
        $this->assertDatabaseCount('audit_log', 0);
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
        $this->assertFalse(Schema::hasTable('portal_settings_audits'));
    }

    private function install(): User
    {
        config(['permission.teams' => false]);
        $this->migratePermissionSchema();
        InstallationState::create(false);
        $admin = User::factory()->create(['is_admin' => true, 'password' => self::PASSWORD]);
        $this->seed(PermissionCatalogSeeder::class);

        return $admin->refresh();
    }
}
