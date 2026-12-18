<?php

namespace Tests\Feature\Api\V1\Users;

use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use Database\Factories\TeamFactory;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class UserHistoryTeamScopeTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_history_only_shows_membership_events_in_teams_the_reader_can_audit(): void
    {
        config(['auth.access.team_workspace_enabled' => true]);
        $reader = $this->createPortalAdmin();
        $target = User::factory()->create();
        $other = User::factory()->create();
        $permitted = $this->team($reader, 'Operations', PermissionCatalog::READ_USERS, PermissionCatalog::READ_AUDIT_TRAIL);
        $noAudit = $this->team($reader, 'Read only', PermissionCatalog::READ_USERS);
        $noDirectory = $this->team($reader, 'Audit only', PermissionCatalog::READ_AUDIT_TRAIL);
        $notMember = TeamFactory::new()->create(['name' => 'Hidden team']);
        $archived = $this->team($reader, 'Archived', PermissionCatalog::READ_USERS, PermissionCatalog::READ_AUDIT_TRAIL);
        $archived->forceFill(['archived_at' => now()])->save();
        $entry = $this->memberAdded($reader, $target, $permitted);
        foreach ([$noAudit, $noDirectory, $notMember, $archived] as $team) {
            $this->memberAdded($reader, $target, $team);
        }
        $this->memberAdded($reader, $other, $permitted);
        $path = "/api/v1/users/{$target->public_id}/history";

        $this->actingAs($reader, 'web')->getJson($path)->assertOk()->assertExactJson([
            'data' => [[
                'id' => $entry,
                'actor_name' => $reader->name,
                'occurred_at' => '2026-12-16T10:00:00Z',
                'event' => 'team_member_added',
                'context' => 'teams',
                'team_name' => 'Operations',
            ]],
            'meta' => ['next_cursor' => null],
        ]);

        config(['auth.access.team_workspace_enabled' => false]);
        $this->getJson($path)->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_losing_team_membership_invalidates_a_history_cursor_and_removes_rows(): void
    {
        config(['auth.access.team_workspace_enabled' => true]);
        $reader = $this->createPortalAdmin();
        $target = User::factory()->create();
        $team = $this->team($reader, 'Operations', PermissionCatalog::READ_USERS, PermissionCatalog::READ_AUDIT_TRAIL);
        for ($i = 0; $i < 26; $i++) {
            $this->memberAdded($reader, $target, $team);
        }
        $path = "/api/v1/users/{$target->public_id}/history";
        $cursor = $this->actingAs($reader, 'web')->getJson($path)
            ->assertOk()->assertJsonCount(25, 'data')->json('meta.next_cursor');
        $this->assertIsString($cursor);

        DB::table('team_memberships')->where(['user_id' => $reader->id, 'team_id' => $team->id])->delete();

        $this->getJson($path.'?'.http_build_query(['cursor' => $cursor]))->assertUnprocessable()->assertJsonMissingPath('data');
        $this->getJson($path)->assertOk()->assertJsonCount(0, 'data');
    }

    private function team(User $reader, string $name, string ...$capabilities): Team
    {
        $team = TeamFactory::new()->create(['name' => $name]);
        $role = Role::query()->create(['team_id' => $team->id, 'name' => 'history reader', 'guard_name' => 'web']);
        foreach ([PermissionCatalog::ACCESS, ...$capabilities] as $capability) {
            $role->givePermissionTo(Permission::findOrCreate($capability, 'web'));
        }
        DB::table('team_memberships')->insert(['user_id' => $reader->id, 'team_id' => $team->id]);
        DB::table('model_has_roles')->insert([
            'team_id' => $team->id,
            'role_id' => $role->id,
            'model_id' => $reader->id,
            'model_type' => $reader->getMorphClass(),
        ]);

        return $team;
    }

    private function memberAdded(User $actor, User $target, Team $team): int
    {
        $at = '2026-12-16 10:00:00';

        return DB::table('audit_log')->insertGetId([
            'log_name' => AuditLogWriter::LOG_NAME,
            'team_id' => $team->id,
            'event' => 'team_member_added',
            'description' => 'Team member added',
            'causer_type' => $actor->getMorphClass(),
            'causer_id' => $actor->id,
            'subject_type' => $target->getMorphClass(),
            'subject_id' => $target->id,
            'properties' => json_encode(['private' => 'synthetic-do-not-return'], JSON_THROW_ON_ERROR),
            'created_at' => $at,
            'updated_at' => $at,
        ]);
    }
}
