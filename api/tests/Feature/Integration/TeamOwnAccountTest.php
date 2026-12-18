<?php

namespace Tests\Feature\Integration;

use App\Http\Middleware\ApplySessionApiPolicy;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Minishlink\WebPush\VAPID;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class TeamOwnAccountTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_team_member_manages_only_own_account_and_device_until_membership_revocation(): void
    {
        [$actor, $design, $support, $admin] = $this->fixtures();
        $this->actingAs($actor)->withSession(['active_team_id' => $support]);
        $this->getJson('/api/v1/account/preferences', ['X-Expected-Account' => (string) $actor->id])->assertOk();
        $this->getJson('/api/v1/account/sessions')->assertOk();
        $this->getJson('/api/v1/auth/session', ['Prefer' => 'include-account-preferences'])
            ->assertOk()->assertJsonPath('meta.account_preferences.locale', 'en');
        $this->getJson('/api/v1/push/config')->assertOk();
        $keys = VAPID::createVapidKeys();
        config([
            'queue.default' => 'database',
            'web-push.enabled' => true,
            'web-push.subject' => 'mailto:push-fixture@example.test',
            'web-push.public_key' => $keys['publicKey'],
            'web-push.private_key' => $keys['privateKey'],
        ]);
        $endpoint = 'https://fcm.googleapis.com/wp/synthetic-team-device';
        $this->postJson('/api/v1/push/subscriptions', [
            'endpoint' => $endpoint,
            'expirationTime' => null,
            'user_id' => $admin->id,
            'keys' => ['p256dh' => VAPID::createVapidKeys()['publicKey'], 'auth' => rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=')],
        ], ['X-Expected-Account' => (string) $actor->id])->assertNoContent();
        $this->assertDatabaseHas('web_push_subscriptions', ['user_id' => $actor->id, 'endpoint_hash' => hash('sha256', $endpoint)]);
        $this->deleteJson('/api/v1/push/subscriptions', ['endpoint' => $endpoint], ['X-Expected-Account' => (string) $actor->id])->assertNoContent();
        $this->assertDatabaseEmpty('web_push_subscriptions');
        $this->getJson('/api/v1/users')->assertForbidden();
        $this->getJson('/api/v1/notifications')->assertForbidden();
        $this->patchJson('/api/v1/account/profile', ['name' => 'Updated Name'], ['X-Expected-Account' => (string) $actor->id])
            ->assertOk();
        $this->assertSame('Updated Name', $actor->refresh()->name);
        $this->assertNotSame('Updated Name', $admin->refresh()->name);

        DB::table('team_memberships')->where('team_id', $design)->where('user_id', $actor->id)->delete();
        $this->getJson('/api/v1/account/preferences')->assertForbidden();
        $this->getJson('/api/v1/push/config')->assertForbidden();
        $this->getJson('/api/v1/auth/session', ['Prefer' => 'include-account-preferences'])
            ->assertOk()->assertJsonMissingPath('meta.account_preferences');

        $this->actingAs($admin)->getJson('/api/v1/account/preferences', ['X-Expected-Account' => (string) $admin->id])->assertOk();
        $this->getJson('/api/v1/push/config')->assertOk();
    }

    public function test_denied_team_workspace_discloses_only_the_current_id_for_logout(): void
    {
        $this->fixtures();
        $unassigned = User::factory()->create(['is_admin' => false]);
        $this->actingAs($unassigned);
        $denied = $this->getJson('/api/v1/auth/session', ['Prefer' => 'include-account-preferences'])
            ->assertForbidden()->assertExactJson(['account_id' => $unassigned->id]);
        $this->assertStringContainsString('no-store', (string) $denied->headers->get('Cache-Control'));
        $this->assertStringContainsString('private', (string) $denied->headers->get('Cache-Control'));
        $this->getJson('/api/v1/auth/session', ['Sec-Fetch-Site' => 'cross-site'])
            ->assertForbidden()->assertJsonMissingPath('account_id');
        $this->postJson('/api/v1/auth/logout', [], ['X-Expected-Account' => (string) $unassigned->id])->assertNoContent();
        $this->getJson('/api/v1/auth/session')->assertUnauthorized()->assertJsonMissingPath('account_id');
    }

    public function test_grants_cannot_be_combined_across_teams_or_used_with_workspace_disabled(): void
    {
        [$actor, $design, $support, $admin] = $this->fixtures();
        $role = Role::query()->where('team_id', $design)->where('name', 'participant')->sole();
        $role->revokePermissionTo(PermissionCatalog::ACCESS);
        $this->actingAs($actor)->withSession(['active_team_id' => $design]);
        $this->getJson('/api/v1/account/preferences')->assertForbidden();
        $this->getJson('/api/v1/push/config')->assertForbidden();

        $role->givePermissionTo(PermissionCatalog::ACCESS);
        $this->getJson('/api/v1/account/preferences', ['X-Expected-Account' => (string) $actor->id])->assertOk();
        config(['auth.access.team_workspace_enabled' => false]);
        $this->getJson('/api/v1/account/preferences')->assertForbidden();
        $this->getJson('/api/v1/push/config')->assertForbidden();
        $this->actingAs($admin)->getJson('/api/v1/account/preferences', ['X-Expected-Account' => (string) $admin->id])->assertOk();
        $this->getJson('/api/v1/push/config')->assertOk();
        $this->assertNotSame($support, $design);
    }

    /** @return array{User,int,int,User} */
    private function fixtures(): array
    {
        config(['permission.teams' => true, 'auth.access.team_workspace_enabled' => true, 'session.driver' => 'database']);
        $this->migratePermissionSchema();
        Route::prefix('api/v1/auth')->middleware(['web', ApplySessionApiPolicy::class])->group(base_path('routes/api/v1/auth.php'));
        $admin = $this->createPortalAdmin();
        $actor = User::factory()->create(['is_admin' => false]);
        $design = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'design', 'name' => 'Design']);
        $support = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'support', 'name' => 'Support']);
        foreach ([$design, $support] as $id) {
            DB::table('team_memberships')->insert(['team_id' => $id, 'user_id' => $actor->id]);
            $role = Role::query()->create(['team_id' => $id, 'guard_name' => 'web', 'name' => 'participant']);
            $role->givePermissionTo(PermissionCatalog::ACCESS);
            if ($id === $design) {
                $role->givePermissionTo(PermissionCatalog::MANAGE_OWN_ACCOUNT);
            }
            DB::table('model_has_roles')->insert([
                'model_id' => $actor->id, 'model_type' => $actor->getMorphClass(), 'role_id' => $role->id, 'team_id' => $id,
            ]);
        }

        return [$actor, $design, $support, $admin];
    }
}
