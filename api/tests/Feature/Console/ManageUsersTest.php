<?php

namespace Tests\Feature\Console;

use App\Actions\Access\ManageUserAccessRequests;
use App\Models\User;
use App\Platform\Installation\InstallationState;
use Illuminate\Contracts\Foundation\MaintenanceMode;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\PendingCommand;
use Mockery;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class ManageUsersTest extends TestCase
{
    use FreshPermissionSchema;

    private const PASSWORD = 'disposable-cli-admin-password';

    private const MEMBER_PASSWORD = 'disposable-cli-member-password';

    public function test_first_admin_creation_is_audited_and_never_replaces_an_existing_claim(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        $this->firstAdmin()->assertSuccessful();

        $admin = User::query()->sole();
        $this->assertTrue($admin->is_admin);
        $this->assertDatabaseHas('audit_log', [
            'causer_id' => null, 'causer_type' => null, 'subject_id' => $admin->id,
            'event' => 'console_user_created', 'properties->first_admin' => true,
        ]);

        // Recovery does not bypass a previous claim, even when the account has been removed.
        $admin->delete();
        $this->artisan('user:manage', ['--first-admin' => true, '--no-interaction' => true])
            ->expectsOutputToContain('already provisioned')->assertSuccessful();
        $this->assertDatabaseCount('users', 0);
        $this->assertSame(1, InstallationState::query()->count());
        $this->assertDatabaseCount('audit_log', 1);
        $this->assertArrayNotHasKey('user:grant-admin', Artisan::all());
        $this->assertArrayNotHasKey('app:grant-admin', Artisan::all());
    }

    public function test_member_creation_requires_a_drained_console_and_records_verified_actor(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        $this->firstAdmin()->assertSuccessful();
        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $admin = User::query()->sole();
        $this->maintenance(false);
        $this->artisan('user:manage')->expectsOutputToContain('maintenance mode')->assertFailed();

        $this->maintenance(true);
        $this->member('incorrect-disposable-proof')->assertFailed();
        $this->assertDatabaseCount('users', 1);

        $this->member(self::PASSWORD)->assertSuccessful();
        $member = User::query()->where('email', 'member@example.test')->sole();
        $this->assertTrue(Hash::check(self::MEMBER_PASSWORD, $member->password));
        $this->assertSame('fixture.member', $member->username);
        $this->assertFalse($member->is_admin);
        $this->assertFalse($member->can('access-admin'));
        $this->assertDatabaseMissing('model_has_roles', ['model_id' => $member->id, 'model_type' => $member->getMorphClass()]);
        $this->assertDatabaseHas('audit_log', [
            'causer_id' => $admin->id, 'subject_id' => $member->id,
            'event' => 'console_user_created', 'properties->first_admin' => false,
        ]);

        $this->member(self::PASSWORD, 'member@example.test', 'different.member')
            ->expectsOutputToContain('An account already uses that email address.')->assertFailed();
        $this->member(self::PASSWORD, 'different@example.test', 'FIXTURE.MEMBER')
            ->expectsOutputToContain('That username is already in use.')->assertFailed();
        $this->assertDatabaseCount('users', 2);
        $this->assertDatabaseCount('audit_log', 2);
    }

    public function test_workspace_accounts_start_without_membership_and_can_request_a_team(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $this->firstAdmin()->assertSuccessful();
        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $defaultTeam = (int) DB::table('teams')->where('slug', 'default')->value('id');
        $this->maintenance(true);
        $this->member(self::PASSWORD, 'baseline@example.test', 'fixture.baseline')->assertSuccessful();
        $existing = User::query()->where('email', 'baseline@example.test')->sole();
        $this->assertDatabaseHas('team_memberships', ['team_id' => $defaultTeam, 'user_id' => $existing->id]);

        config(['auth.access.team_workspace_enabled' => true, 'auth.access.team_requests_allowed' => true]);
        $this->member(self::PASSWORD)->assertSuccessful();
        $member = User::query()->where('email', 'member@example.test')->sole();
        $this->assertDatabaseMissing('team_memberships', ['user_id' => $member->id]);
        $this->assertDatabaseMissing('model_has_roles', ['model_id' => $member->id, 'model_type' => $member->getMorphClass()]);
        $this->artisan('sync:access', ['--no-interaction' => true])->assertSuccessful();
        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $this->assertDatabaseMissing('team_memberships', ['user_id' => $member->id]);
        $this->assertDatabaseHas('team_memberships', ['team_id' => $defaultTeam, 'user_id' => $existing->id]);

        $this->maintenance(false);
        Route::prefix('api/v1/auth')->middleware('web')->group(base_path('routes/api/v1/auth.php'));
        $this->actingAs($member)->getJson('/api/v1/auth/access-request')
            ->assertOk()->assertJsonPath('request_eligibility', 'eligible');
        $this->getJson('/api/v1/auth/access-request/teams')
            ->assertOk()->assertJsonPath('data.0.id', $this->teamPublicId((int) $defaultTeam));
        $this->postJson('/api/v1/auth/access-request', ['reason' => 'Need team access for my work.', 'team_ids' => [$this->teamPublicId((int) $defaultTeam)]])
            ->assertCreated()->assertJsonCount(1, 'team_requests');
        $this->assertDatabaseMissing('team_memberships', ['user_id' => $member->id]);
        $this->assertSame('waiting_for_role', app(ManageUserAccessRequests::class)->requestEligibility($existing));
    }

    public function test_first_admin_cmd_cannot_choose_a_mismatched_migrated_permission_schema(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        config(['permission.teams' => false]);
        $this->firstAdmin()->expectsOutputToContain('permission schema does not match')->assertFailed();
        $this->assertDatabaseCount('users', 0);
        $this->assertSame(0, InstallationState::query()->count());
    }

    private function firstAdmin(): PendingCommand
    {
        return $this->artisan('user:manage', ['--first-admin' => true])
            ->expectsQuestion('Admin name', 'Fixture Admin')
            ->expectsQuestion('Admin email', 'admin@example.test')
            ->expectsQuestion('Admin username (optional)', '')
            ->expectsQuestion('Admin password (at least 8 characters)', self::PASSWORD)
            ->expectsQuestion('Confirm admin password', self::PASSWORD);
    }

    private function member(string $actorPassword, string $email = 'member@example.test', string $username = 'Fixture.Member'): PendingCommand
    {
        return $this->artisan('user:manage')
            ->expectsQuestion('Member name', 'Fixture Member')
            ->expectsQuestion('Member email', $email)
            ->expectsQuestion('Member username (optional)', $username)
            ->expectsQuestion('Member password (at least 8 characters)', self::MEMBER_PASSWORD)
            ->expectsQuestion('Confirm member password', self::MEMBER_PASSWORD)
            ->expectsConfirmation("Confirm that portal requests are drained and create Member {$email}?", 'yes')
            ->expectsQuestion('Existing enabled Admin email', 'admin@example.test')
            ->expectsQuestion('Existing Admin password', $actorPassword);
    }

    private function maintenance(bool $active): void
    {
        $mock = Mockery::mock(MaintenanceMode::class);
        $mock->shouldReceive('active')->andReturn($active);
        $this->app->instance(MaintenanceMode::class, $mock);
    }
}
