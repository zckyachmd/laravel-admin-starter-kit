<?php

namespace Tests\Feature\Api\V1\Account;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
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
        $this->assertDatabaseCount('account_profile_audits', 3);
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
        $this->assertDatabaseCount('account_profile_audits', 0);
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
