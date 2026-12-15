<?php

namespace Tests\Feature\Console;

use App\Models\User;
use Illuminate\Contracts\Foundation\MaintenanceMode;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Testing\PendingCommand;
use Mockery;
use Tests\TestCase;

final class CreateUserTest extends TestCase
{
    private const PASSWORD = 'disposable-cli-admin-password';

    private const MEMBER_PASSWORD = 'disposable-cli-member-password';

    public function test_first_admin_creation_is_audited_and_never_replaces_an_existing_claim(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        $this->firstAdmin()->assertSuccessful();

        $admin = User::query()->sole();
        $this->assertTrue($admin->is_admin);
        $this->assertDatabaseHas('console_user_creation_audits', [
            'actor_id' => null, 'user_id' => $admin->id, 'first_admin' => true,
        ]);

        // Recovery does not bypass a previous claim, even when the account has been removed.
        $admin->delete();
        $this->artisan('user:create', ['--first-admin' => true, '--no-interaction' => true])
            ->expectsOutputToContain('already provisioned')->assertSuccessful();
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('first_admin_claims', 1);
        $this->assertDatabaseCount('console_user_creation_audits', 1);
        $this->assertArrayHasKey('user:grant-admin', Artisan::all());
        $this->assertArrayNotHasKey('app:grant-admin', Artisan::all());
    }

    public function test_member_creation_requires_a_drained_console_and_records_verified_actor(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        $this->firstAdmin()->assertSuccessful();
        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $admin = User::query()->sole();
        $this->maintenance(false);
        $this->artisan('user:create')->expectsOutputToContain('maintenance mode')->assertFailed();

        $this->maintenance(true);
        $this->member('incorrect-disposable-proof')->assertFailed();
        $this->assertDatabaseCount('users', 1);

        $this->member(self::PASSWORD)->assertSuccessful();
        $member = User::query()->where('email', 'member@example.test')->sole();
        $this->assertTrue(Hash::check(self::MEMBER_PASSWORD, $member->password));
        $this->assertFalse($member->is_admin);
        $this->assertFalse($member->can('access-admin'));
        $role = DB::table('roles')->where('name', 'member')->value('id');
        $this->assertDatabaseHas('model_has_roles', ['role_id' => $role, 'model_id' => $member->id]);
        $this->assertDatabaseHas('console_user_creation_audits', [
            'actor_id' => $admin->id, 'user_id' => $member->id, 'first_admin' => false,
        ]);

        $this->member(self::PASSWORD)->assertFailed();
        $this->assertDatabaseCount('users', 2);
        $this->assertDatabaseCount('console_user_creation_audits', 2);
    }

    public function test_first_admin_cmd_cannot_choose_a_mismatched_migrated_permission_schema(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        config(['permission.teams' => false]);
        $this->firstAdmin()->expectsOutputToContain('permission schema does not match')->assertFailed();
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('first_admin_claims', 0);
    }

    private function firstAdmin(): PendingCommand
    {
        return $this->artisan('user:create', ['--first-admin' => true])
            ->expectsQuestion('Admin name', 'Fixture Admin')
            ->expectsQuestion('Admin email', 'admin@example.test')
            ->expectsQuestion('Admin password (at least 16 characters)', self::PASSWORD)
            ->expectsQuestion('Confirm admin password', self::PASSWORD);
    }

    private function member(string $actorPassword): PendingCommand
    {
        return $this->artisan('user:create')
            ->expectsQuestion('Member name', 'Fixture Member')
            ->expectsQuestion('Member email', 'member@example.test')
            ->expectsQuestion('Member password (at least 16 characters)', self::MEMBER_PASSWORD)
            ->expectsQuestion('Confirm member password', self::MEMBER_PASSWORD)
            ->expectsConfirmation('Confirm that portal requests are drained and create Member member@example.test?', 'yes')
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
