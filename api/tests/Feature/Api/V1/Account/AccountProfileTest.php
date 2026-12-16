<?php

namespace Tests\Feature\Api\V1\Account;

use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Actions\LogActivityAction;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

class AccountProfileTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/account/profile';

    public function test_admin_updates_only_their_display_name(): void
    {
        $admin = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();
        $name = str_repeat('é', 255);

        $this->actingAs($admin, 'web')->patchJson(self::PATH, ['name' => "  $name  "])
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => ['id' => $admin->id, 'name' => $name, 'email' => $admin->email]]);

        $this->assertDatabaseHas('users', [
            'id' => $admin->id, 'name' => $name, 'email' => $admin->email, 'is_admin' => true,
        ]);
        $this->assertDatabaseHas('users', ['id' => $other->id, 'name' => $other->name]);
        $this->assertDatabaseCount('users', 2);
    }

    public function test_optional_username_is_normalized_unique_preserved_and_clearable(): void
    {
        $first = $this->createPortalAdmin();
        $second = $this->createPortalAdmin();
        $this->actingAs($first, 'web')->patchJson(self::PATH, ['name' => 'First', 'username' => 'Portal.User'])
            ->assertOk()->assertJsonPath('data.username', 'portal.user');
        $this->patchJson(self::PATH, ['name' => 'First Edited'])->assertOk()->assertJsonPath('data.username', 'portal.user');

        $this->actingAs($second, 'web')->patchJson(self::PATH, ['name' => 'Collision', 'username' => 'PORTAL.USER'])
            ->assertUnprocessable()->assertJsonValidationErrors('profile.username');
        $this->assertSame($second->name, $second->fresh()->name);

        $this->actingAs($first, 'web')->patchJson(self::PATH, ['name' => 'First', 'username' => null])
            ->assertOk()->assertJsonMissingPath('data.username');
        $this->assertNull($first->fresh()->username);
        $this->assertDatabaseCount('activity_log', 3);
    }

    public function test_display_name_write_rejects_an_account_switch_without_touching_either_profile(): void
    {
        $first = $this->createPortalAdmin();
        $current = $this->createPortalAdmin();

        $this->actingAs($current, 'web')->patchJson(self::PATH, ['name' => 'Unintended change'], [
            'X-Expected-Account' => (string) $first->getKey(),
        ])->assertConflict();

        $this->assertSame($first->name, $first->fresh()->name);
        $this->assertSame($current->name, $current->fresh()->name);
        $this->assertDatabaseCount('activity_log', 0);
    }

    public function test_username_only_records_redacted_profile_activity_and_unchanged_profile_does_not(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Existing Display Name']);
        $requestId = str_repeat('a', 32);
        $input = ['name' => $admin->name, 'username' => 'new.username'];
        $this->actingAs($admin)->withServerVariables(['PORTAL_REQUEST_ID' => $requestId])->patchJson(self::PATH, $input)->assertOk();
        $this->patchJson(self::PATH, $input)->assertOk();
        $entry = Activity::query()->sole();
        $this->assertSame(ActivityRecorder::ACCOUNT_PROFILE_UPDATED, $entry->event);
        $this->assertSame(['request_id' => $requestId], $entry->properties?->all());
        $this->assertEmpty($entry->attribute_changes);
        $this->assertNull($entry->subject_id);
        $this->getJson('/api/v1/activity?kind=actions')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.event', ActivityRecorder::ACCOUNT_PROFILE_UPDATED)
            ->assertJsonMissingPath('data.0.request_id')->assertDontSee('new.username');
        $this->getJson('/api/v1/activity?kind=visits')->assertOk()->assertJsonCount(0, 'data');
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_failed_activity_rolls_back_profile_write(): void
    {
        $admin = $this->createPortalAdmin();
        $this->mock(LogActivityAction::class)->shouldReceive('execute')->once()->andReturn(new Activity);
        $this->withoutExceptionHandling();

        try {
            $this->actingAs($admin)->patchJson(self::PATH, ['name' => 'Uncommitted name', 'username' => 'new.username']);
            $this->fail('Profile write must fail when its activity cannot be saved.');
        } catch (LogicException $exception) {
            $this->assertSame('Profile activity record was not written.', $exception->getMessage());
        }

        $this->assertSame($admin->name, $admin->fresh()->name);
        $this->assertNull($admin->fresh()->username);
        $this->assertDatabaseCount('activity_log', 0);
    }

    public function test_retiring_legacy_profile_table_does_not_copy_or_restore_its_rows(): void
    {
        $migration = require database_path('legacy-migrations/2026_12_16_000043_drop_account_profile_audits.php');
        $this->assertFalse(Schema::hasTable('account_profile_audits'));
        $migration->down();
        DB::table('account_profile_audits')->insert(['actor_id' => 123, 'created_at' => now('UTC')]);

        $migration->up();
        $this->assertFalse(Schema::hasTable('account_profile_audits'));
        $this->assertDatabaseCount('activity_log', 0);
        $migration->down();
        $this->assertDatabaseCount('account_profile_audits', 0);
        $migration->up();
    }

    #[DataProvider('invalidPayloads')]
    public function test_invalid_payload_leaves_profile_unchanged(array $payload, string $field): void
    {
        $admin = $this->createPortalAdmin();
        $originalName = $admin->name;

        $this->actingAs($admin, 'web')->patchJson(self::PATH, $payload)
            ->assertUnprocessable()->assertJsonValidationErrors($field);

        $this->assertSame($originalName, $admin->refresh()->name);
    }

    public static function invalidPayloads(): array
    {
        return [
            'missing' => [[], 'profile.name'],
            'blank' => [['name' => " \t "], 'profile.name'],
            'null name' => [['name' => null], 'profile.name'],
            'numeric' => [['name' => 123], 'profile.name'],
            'array' => [['name' => ['Admin']], 'profile.name'],
            'too long' => [['name' => str_repeat('é', 256)], 'profile.name'],
            'email' => [['name' => 'A', 'email' => 'other@example.test'], 'profile'],
            'null extra' => [['name' => 'A', 'id' => null], 'profile'],
            'username email' => [['name' => 'A', 'username' => 'admin@example.test'], 'profile.username'],
            'username non-ASCII' => [['name' => 'A', 'username' => 'jéuser'], 'profile.username'],
            'username short' => [['name' => 'A', 'username' => 'ab'], 'profile.username'],
            'role' => [['name' => 'A', 'is_admin' => false], 'profile'],
            'token key' => [['name' => 'A', '_token' => null], 'profile'],
        ];
    }

    public function test_guest_non_admin_and_disabled_admin_cannot_update(): void
    {
        $payload = ['name' => 'Changed'];
        $this->patchJson(self::PATH, $payload)->assertUnauthorized();

        $member = User::factory()->create();
        $disabled = User::factory()->create(['is_admin' => true, 'is_disabled' => true]);

        $this->actingAs($member, 'web')->patchJson(self::PATH, $payload)->assertForbidden();
        $this->actingAs($disabled, 'web')->patchJson(self::PATH, $payload)->assertForbidden();
        $this->assertDatabaseMissing('users', $payload);
    }

    public function test_write_limit_is_scoped_to_each_admin(): void
    {
        $admin = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();

        $this->actingAs($admin, 'web');
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->patchJson(self::PATH, ['name' => 'Saved'])->assertOk();
        }

        $this->patchJson(self::PATH, ['name' => 'Blocked'])->assertTooManyRequests();
        $this->assertSame('Saved', $admin->refresh()->name);
        $this->actingAs($other, 'web')->patchJson(self::PATH, ['name' => 'A'])->assertOk();
        $this->assertSame('A', $other->refresh()->name);
    }
}
