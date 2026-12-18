<?php

namespace Tests\Feature\Integration;

use App\Http\Middleware\RequireXsrfToken;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class TeamOwnershipTransferTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_named_eligible_recipient_can_accept_and_old_owner_keeps_membership(): void
    {
        config(['auth.access.team_workspace_enabled' => true]);
        Route::middleware('api')->prefix('api')->group(base_path('routes/api.php'));
        $owner = $this->createPortalAdmin();
        $recipient = User::factory()->create();
        $other = User::factory()->create();
        $outsider = User::factory()->create();
        $team = $this->insertTeamFixture(['slug' => 'ownership-test', 'name' => 'Fixture team', 'owner_user_id' => $owner->id]);
        DB::table('team_memberships')->insert(array_map(fn (User $user) => ['team_id' => $team, 'user_id' => $user->id], [$owner, $recipient, $other]));
        $role = Role::query()->create(['name' => 'admin', 'guard_name' => 'web', 'team_id' => $team]);
        $role->givePermissionTo('portal.access', 'users.read');
        $originalGrants = $role->permissions()->orderBy('name')->pluck('name')->all();
        $path = '/api/v1/teams/'.$team.'/ownership-transfer';
        $this->withoutMiddleware(RequireXsrfToken::class)->actingAs($owner);
        $body = ['recipient_id' => $recipient->id, 'confirmation' => 'Fixture team', 'password' => 'password'];
        $header = ['X-Expected-Account' => $owner->id];
        $this->postJson($path, array_replace($body, ['recipient_id' => $outsider->id]), $header)
            ->assertUnprocessable()->assertJsonValidationErrors('recipient_id');
        $this->postJson($path, array_replace($body, ['recipient_id' => $owner->id]), $header)
            ->assertUnprocessable()->assertJsonValidationErrors('recipient_id');
        $transfer = $this->postJson($path, $body, $header)->assertCreated()->assertJsonPath('data.pending.can_accept', false)->json('data.pending.id');
        $this->assertDatabaseHas('teams', ['id' => $team, 'owner_user_id' => $owner->id]);
        $this->assertDatabaseMissing('model_has_roles', ['model_id' => $recipient->id, 'team_id' => $team]);
        $this->actingAs($other)->getJson($path)->assertOk()->assertJsonPath('data.pending', null);
        $accept = $path.'/'.$transfer.'/accept';
        $this->postJson($accept, ['password' => 'password'], ['X-Expected-Account' => $other->id])->assertNotFound();
        $this->actingAs($recipient)->getJson($path)->assertOk()->assertJsonPath('data.pending.can_accept', true);
        $this->postJson($accept, ['password' => 'password'], ['X-Expected-Account' => $recipient->id])->assertNoContent();
        $this->postJson($accept, ['password' => 'password'], ['X-Expected-Account' => $recipient->id])->assertNotFound();
        $this->assertDatabaseHas('teams', ['id' => $team, 'owner_user_id' => $recipient->id]);
        $this->assertDatabaseHas('team_memberships', ['team_id' => $team, 'user_id' => $owner->id]);
        $this->assertDatabaseHas('model_has_roles', ['model_id' => $recipient->id, 'team_id' => $team, 'role_id' => $role->id]);
        $this->assertSame($originalGrants, $role->permissions()->orderBy('name')->pluck('name')->all());
        $this->assertDatabaseMissing('platform_role_assignments', ['user_id' => $recipient->id]);
        $this->assertDatabaseHas('audit_log', ['event' => 'team_ownership_transferred', 'causer_id' => $recipient->id, 'team_id' => $team,
            'properties->previous_owner_id' => $owner->id, 'properties->new_owner_id' => $recipient->id]);
    }

    public function test_expired_transfer_never_changes_owner_and_can_be_replaced(): void
    {
        config(['auth.access.team_workspace_enabled' => true]);
        Route::middleware('api')->prefix('api')->group(base_path('routes/api.php'));
        $owner = $this->createPortalAdmin();
        $recipient = User::factory()->create();
        $team = $this->insertTeamFixture(['slug' => 'expiry-test', 'name' => 'Expiry team', 'owner_user_id' => $owner->id]);
        foreach ([$owner, $recipient] as $member) {
            DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $member->id]);
        }
        $path = '/api/v1/teams/'.$team.'/ownership-transfer';
        $body = ['recipient_id' => $recipient->id, 'confirmation' => 'Expiry team', 'password' => 'password'];
        $this->withoutMiddleware(RequireXsrfToken::class)->actingAs($owner);
        $id = $this->postJson($path, $body, ['X-Expected-Account' => $owner->id])->assertCreated()->json('data.pending.id');
        $this->travel(25)->hours();
        $this->actingAs($recipient)->postJson($path.'/'.$id.'/accept', ['password' => 'password'], ['X-Expected-Account' => $recipient->id])->assertNotFound();
        $this->assertDatabaseHas('teams', ['id' => $team, 'owner_user_id' => $owner->id]);
        $new = $this->actingAs($owner)->postJson($path, $body, ['X-Expected-Account' => $owner->id])->assertCreated()->json('data.pending.id');
        $this->assertNotSame($id, $new);
    }
}
