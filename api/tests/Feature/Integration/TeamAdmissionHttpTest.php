<?php

namespace Tests\Feature\Integration;

use App\Actions\Teams\SendTeamInvitation;
use App\Jobs\Auth\DeliverTeamInvitation;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Settings\InstanceSettings;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class TeamAdmissionHttpTest extends TestCase
{
    use FreshPermissionSchema;

    private const string PASSWORD = 'password';

    private const array ORIGIN = ['Origin' => 'http://localhost'];

    public function createApplication()
    {
        $app = require Application::inferBasePath().'/bootstrap/app.php';
        $app->afterBootstrapping(LoadConfiguration::class, static function ($app): void {
            $app['config']->set([
                'app.url' => 'http://localhost', 'app.debug' => false, 'permission.teams' => true,
                'auth.access.team_workspace_enabled' => true, 'auth.access.team_member_admission_allowed' => true,
                'auth.team_invitations.local_preview' => true, 'queue.default' => 'database',
            ]);
        });
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    public function test_one_global_mode_defaults_to_direct_add_and_adds_without_a_role(): void
    {
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $recipient = User::factory()->create();
        $url = '/api/v1/teams/'.$team.'/users/admissions';

        $this->actingAs($admin);
        $admission = '/api/v1/teams/'.$team.'/users/admission';
        $this->artisan('sync:settings')->assertSuccessful();
        $this->getJson($admission)->assertOk()->assertExactJson(['data' => [
            'can_invite' => false, 'can_add_directly' => true, 'can_search_candidates' => true, 'requires_totp' => false,
        ]]);
        $invite = '/api/v1/teams/'.$team.'/users/invitations';
        $this->postJson($invite, ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertNotFound();
        InstanceSettings::set('team_direct_add', false);
        $this->getJson($admission)->assertOk()->assertExactJson(['data' => [
            'can_invite' => true, 'can_add_directly' => false, 'can_search_candidates' => true, 'requires_totp' => false,
        ]]);
        $this->postJson($url, ['email' => $recipient->email, 'password' => self::PASSWORD])->assertForbidden();
        $this->postJson($url, ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertForbidden();
        $this->getJson('/api/v1/settings')->assertOk()
            ->assertJsonPath('data.settings.team_direct_add.available', true)
            ->assertJsonPath('data.settings.team_direct_add.enabled', false);

        $this->patchJson('/api/v1/settings', ['password' => self::PASSWORD, 'settings' => ['team_direct_add' => true]], self::ORIGIN)
            ->assertOk()->assertJsonPath('data.settings.team_direct_add.enabled', true);
        $this->getJson($admission)->assertOk()->assertJsonPath('data.can_add_directly', true);
        $this->postJson($url, ['email' => $recipient->email, 'password' => 'wrong'], self::ORIGIN)->assertUnprocessable()->assertJsonValidationErrors('password');

        $this->postJson($url, ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertNoContent();
        $this->postJson($url, ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertNoContent();
        $this->assertDatabaseHas('team_memberships', ['team_id' => $team, 'user_id' => $recipient->id]);
        $this->assertDatabaseMissing('model_has_roles', ['team_id' => $team, 'model_id' => $recipient->id]);
        $this->assertSame(1, DB::table('audit_log')->where('event', 'team_member_added')->where('team_id', $team)->count());

        InstanceSettings::set('team_direct_add', false);
        $this->getJson($admission)->assertOk()->assertJsonPath('data.can_add_directly', false);
        $this->postJson($url, ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertForbidden();
    }

    public function test_candidate_search_is_scoped_bounded_masked_and_revalidated_on_write(): void
    {
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $this->artisan('sync:settings')->assertSuccessful();
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $otherTeam = $this->insertTeamFixture(['slug' => 'other', 'name' => 'Other']);
        $eligible = User::factory()->create(['name' => 'Alice Fixture', 'email' => 'alice@example.test']);
        $disabled = User::factory()->create(['name' => 'Alice Disabled', 'is_disabled' => true]);
        $member = User::factory()->create(['name' => 'Alice Member']);
        User::factory()->unverified()->create(['name' => 'Alice Unverified']);
        DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $member->id]);

        $this->actingAs($admin);
        $url = '/api/v1/teams/'.$team.'/users/';
        $headers = ['X-Expected-Account' => $admin->id];
        $this->getJson($url.'admission-candidates?q=al', $headers)->assertUnprocessable();
        $this->getJson($url.'admission-candidates?q=Alice', $headers)->assertOk()
            ->assertExactJson(['data' => [['id' => $eligible->id, 'name' => 'Alice Fixture', 'email_hint' => 'a•••@e•••']]]);
        $this->getJson($url.'admission-candidates?q=alice%40example.test', $headers)->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/teams/'.$otherTeam.'/users/admission-candidates?q=Alice', $headers)->assertNotFound();
        $this->postJson($url.'admissions', ['candidate_id' => $disabled->id, 'password' => self::PASSWORD], self::ORIGIN)
            ->assertNotFound();
        $this->postJson($url.'admissions', ['candidate_id' => $eligible->id, 'email' => $eligible->email, 'password' => self::PASSWORD], self::ORIGIN)
            ->assertUnprocessable();
        $this->postJson($url.'admissions', ['candidate_id' => $eligible->id, 'password' => self::PASSWORD], self::ORIGIN)
            ->assertNoContent();
        $this->assertDatabaseHas('team_memberships', ['team_id' => $team, 'user_id' => $eligible->id]);
        $this->getJson($url.'admission-candidates?q=Alice', $headers)->assertOk()->assertJsonCount(0, 'data');

        InstanceSettings::set('team_direct_add', false);
        $invited = User::factory()->unverified()->create(['name' => 'Invitee Without Verification']);
        $this->getJson($url.'admission-candidates?q=Invitee', $headers)->assertOk()->assertJsonPath('data.0.id', $invited->id);
        $this->postJson($url.'invitations', ['candidate_id' => $invited->id, 'password' => self::PASSWORD], self::ORIGIN)
            ->assertNoContent(202);
        $this->assertDatabaseCount('team_invitations', 1);
        $this->assertDatabaseCount('jobs', 1);
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $team, 'user_id' => $invited->id]);
    }

    #[DataProvider('decisions')]
    public function test_existing_account_can_decide_without_account_activation(string $decision): void
    {
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin(['email_verified_at' => null]);
        $team = $this->insertTeamFixture(['slug' => 'design', 'name' => 'Design']);
        $recipient = User::factory()->unverified()->create(['email' => 'actual@example.test']);
        $other = User::factory()->create();
        $passwordBefore = $recipient->getAuthPassword();
        $accountCount = User::query()->count();
        $this->artisan('sync:settings')->assertSuccessful();
        InstanceSettings::set('team_direct_add', false);
        $this->actingAs($admin);
        $this->postJson('/api/v1/teams/'.$team.'/users/invitations', ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertNotFound();
        $operator = '/api/v1/team-administration/'.$team.'/invitations';
        $this->postJson($operator, ['email' => 'unknown@example.test', 'password' => self::PASSWORD], self::ORIGIN)->assertNoContent(202);
        $this->postJson($operator, ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertNoContent(202);
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $team, 'user_id' => $recipient->id]);
        $messages = new class implements SendTeamInvitation
        {
            /** @var list<string> */
            public array $urls = [];

            public function handle(string $email, string $url): string
            {
                $this->urls[] = $url;

                return 'test';
            }
        };
        $this->instance(SendTeamInvitation::class, $messages);
        $this->assertDatabaseCount('jobs', 2);
        $this->assertSame(2, DB::table('jobs')->where('queue', DeliverTeamInvitation::QUEUE)->count());
        for ($index = 0; $index < 2; $index++) {
            $this->artisan('queue:work', [
                'connection' => 'database',
                '--queue' => DeliverTeamInvitation::QUEUE,
                '--once' => true,
                '--sleep' => 0,
                '--force' => true,
            ])->assertSuccessful();
        }
        $this->assertDatabaseEmpty('jobs');
        $this->assertDatabaseEmpty('failed_jobs');
        $this->assertCount(1, $messages->urls);
        $token = substr((string) parse_url($messages->urls[0], PHP_URL_FRAGMENT), strlen('token='));

        $this->actingAs($other)->postJson('/api/v1/auth/team-invitations/context', ['token' => $token], self::ORIGIN)->assertUnprocessable();
        $this->actingAs($recipient)->postJson('/api/v1/auth/team-invitations/context', ['token' => $token], self::ORIGIN)
            ->assertOk()->assertHeader('Referrer-Policy', 'no-referrer')->assertJsonPath('data.team_name', 'Design');
        $this->postJson('/api/v1/auth/team-invitations/'.$decision, ['token' => $token], self::ORIGIN)->assertNoContent();
        $this->postJson('/api/v1/auth/team-invitations/accept', ['token' => $token], self::ORIGIN)->assertUnprocessable();
        $membership = ['team_id' => $team, 'user_id' => $recipient->id];
        if ($decision === 'accept') {
            $this->assertDatabaseHas('team_memberships', $membership);
            $this->assertDatabaseHas('audit_log', ['team_id' => $team, 'event' => 'team_invitation_accepted', 'subject_id' => $recipient->id]);
        } else {
            $this->assertDatabaseMissing('team_memberships', $membership);
            $this->assertDatabaseHas('audit_log', ['team_id' => $team, 'event' => 'team_invitation_declined', 'causer_id' => null, 'subject_id' => null]);
        }
        $this->assertDatabaseMissing('model_has_roles', ['team_id' => $team, 'model_id' => $recipient->id]);
        $this->assertFalse(Schema::hasTable('member_invitations'));
        $this->assertDatabaseCount('users', $accountCount);
        $actual = $recipient->refresh();
        $this->assertSame($passwordBefore, $actual->getAuthPassword());
        $this->assertNull($actual->email_verified_at);
        $this->assertFalse($actual->requires_setup);
    }

    public function test_invitation_worker_failure_keeps_retry_and_logs_only_the_trusted_request_id(): void
    {
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $recipient = User::factory()->create();
        $this->artisan('sync:settings')->assertSuccessful();
        InstanceSettings::set('team_direct_add', false);
        $this->instance(SendTeamInvitation::class, new class implements SendTeamInvitation
        {
            public function handle(string $email, string $url): string
            {
                throw new RuntimeException('Synthetic sensitive sender failure.');
            }
        });
        Log::spy();
        $requestId = '0123456789abcdef0123456789abcdef';
        $this->withServerVariables(['PORTAL_REQUEST_ID' => $requestId])->actingAs($admin)
            ->postJson('/api/v1/team-administration/'.$team.'/invitations', [
                'email' => $recipient->email, 'password' => self::PASSWORD,
            ], self::ORIGIN + ['X-Request-ID' => 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'])->assertNoContent(202);

        $this->artisan('queue:work', [
            'connection' => 'database', '--queue' => DeliverTeamInvitation::QUEUE,
            '--once' => true, '--sleep' => 0, '--force' => true,
        ])->assertSuccessful();

        Log::shouldHaveReceived('log')->with('warning', 'team.invitation.delivery', [
            'request_id' => $requestId, 'outcome' => 'failed',
        ])->once();
        $this->assertDatabaseHas('jobs', ['queue' => DeliverTeamInvitation::QUEUE, 'attempts' => 1]);
        $this->assertDatabaseEmpty('failed_jobs');
        $this->assertDatabaseCount('team_invitations', 1);
    }

    public function test_pausing_team_invitations_immediately_blocks_both_issuers_decisions_and_queued_delivery(): void
    {
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $recipient = User::factory()->create(['email' => 'linked@example.test']);
        $pending = User::factory()->create(['email' => 'queued@example.test']);
        $scoped = '/api/v1/teams/'.$team.'/users/invitations';
        $operator = '/api/v1/team-administration/'.$team.'/invitations';
        $this->actingAs($admin);
        $this->artisan('sync:settings')->assertSuccessful();
        InstanceSettings::set('team_direct_add', false);
        $this->getJson('/api/v1/settings')->assertOk()->assertJsonPath('data.settings.team_invitations.enabled', true);

        $transport = new class implements SendTeamInvitation
        {
            /** @var list<string> */
            public array $urls = [];

            public function handle(string $email, string $url): string
            {
                $this->urls[] = $url;

                return 'test';
            }
        };
        $this->instance(SendTeamInvitation::class, $transport);
        $runWorker = fn () => $this->artisan('queue:work', [
            'connection' => 'database', '--queue' => DeliverTeamInvitation::QUEUE,
            '--once' => true, '--sleep' => 0, '--force' => true,
        ])->assertSuccessful()->run();

        $this->postJson($scoped, ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertNoContent(202);
        $runWorker();
        $this->assertCount(1, $transport->urls);
        $token = substr((string) parse_url($transport->urls[0], PHP_URL_FRAGMENT), strlen('token='));
        $this->postJson($operator, ['email' => $pending->email, 'password' => self::PASSWORD], self::ORIGIN)->assertNoContent(202);
        $this->assertDatabaseCount('jobs', 1);

        InstanceSettings::set('team_direct_add', true);
        $this->patchJson('/api/v1/settings', ['password' => self::PASSWORD, 'settings' => ['team_invitations' => false]], self::ORIGIN)
            ->assertOk()->assertJsonPath('data.settings.team_invitations.enabled', false)
            ->assertJsonMissingPath('data.settings.member_invitations');
        $this->getJson('/api/v1/teams/'.$team.'/users/admission')->assertOk()
            ->assertJsonPath('data.can_invite', false)->assertJsonPath('data.can_add_directly', true);
        foreach ([$scoped, $operator] as $issue) {
            $this->postJson($issue, ['email' => 'new@example.test', 'password' => self::PASSWORD], self::ORIGIN)->assertNotFound();
        }
        $this->actingAs($recipient);
        foreach (['context', 'accept', 'decline'] as $decision) {
            $this->postJson('/api/v1/auth/team-invitations/'.$decision, ['token' => $token], self::ORIGIN)->assertNotFound();
        }
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $team, 'user_id' => $recipient->id]);
        $this->assertSame(2, DB::table('team_invitations')->whereNull('accepted_at')->whereNull('declined_at')->count());
        $runWorker();
        $this->assertCount(1, $transport->urls);
        $this->assertDatabaseEmpty('jobs');
        $this->assertDatabaseEmpty('failed_jobs');

        $this->actingAs($admin)->patchJson('/api/v1/settings', ['password' => self::PASSWORD, 'settings' => ['team_invitations' => true]], self::ORIGIN)
            ->assertOk()->assertJsonPath('data.settings.team_invitations.enabled', true);
        $this->getJson('/api/v1/teams/'.$team.'/users/admission')->assertOk()->assertJsonPath('data.can_invite', false);
        $this->assertDatabaseEmpty('jobs');
        $this->actingAs($recipient)->postJson('/api/v1/auth/team-invitations/accept', ['token' => $token], self::ORIGIN)->assertNoContent();
        $this->assertDatabaseHas('team_memberships', ['team_id' => $team, 'user_id' => $recipient->id]);
        $this->assertDatabaseMissing('model_has_roles', ['team_id' => $team, 'model_id' => $recipient->id]);
    }

    public static function decisions(): array
    {
        return ['accept existing membership' => ['accept'], 'decline without membership' => ['decline']];
    }

    public function test_scoped_custom_inviter_cannot_direct_add_and_orphan_privileges_cannot_activate(): void
    {
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $inviter = User::factory()->create();
        $recipient = User::factory()->create();
        $role = Role::create(['team_id' => $team, 'name' => 'inviter', 'guard_name' => 'web']);
        $role->givePermissionTo(PermissionCatalog::ACCESS, PermissionCatalog::INVITE_MEMBER);
        DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $inviter->id]);
        foreach ([$inviter, $recipient] as $user) {
            DB::table('model_has_roles')->insert(['team_id' => $team, 'role_id' => $role->id, 'model_id' => $user->id, 'model_type' => $user->getMorphClass()]);
        }
        $this->artisan('sync:settings')->assertSuccessful();
        InstanceSettings::set('team_direct_add', true);
        $url = '/api/v1/teams/'.$team.'/users/admissions';
        $this->actingAs($inviter)->postJson($url, ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertForbidden();
        $this->actingAs($admin)->postJson($url, ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertConflict();
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $team, 'user_id' => $recipient->id]);
    }

    public function test_verified_recipient_can_preview_and_decide_private_invitation_only_once(): void
    {
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $recipient = User::factory()->create();
        $other = User::factory()->create();
        $unverified = User::factory()->unverified()->create();
        $this->artisan('sync:settings')->assertSuccessful();
        InstanceSettings::set('team_direct_add', false);
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $issue = '/api/v1/team-administration/'.$team.'/invitations';
        $this->actingAs($admin)->postJson($issue, ['email' => $unverified->email, 'password' => self::PASSWORD], self::ORIGIN)->assertAccepted();
        $this->assertDatabaseEmpty('notifications');
        for ($i = 0; $i < 2; $i++) {
            $this->postJson($issue, ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertAccepted();
        }
        $this->assertDatabaseCount('notifications', 1);
        $notice = DB::table('notifications')->sole();
        $this->assertSame($recipient->id, $notice->notifiable_id);
        $this->assertSame('team_invitation_received', $notice->type);
        $this->assertSame([], json_decode($notice->data, true, flags: JSON_THROW_ON_ERROR));
        $path = '/api/v1/auth/team-invitations/in-app';
        $item = $path.'/'.$notice->id;
        $this->actingAs($unverified)->getJson($path, ['X-Expected-Account' => $unverified->id])->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($other)->getJson($item, ['X-Expected-Account' => $other->id])->assertNotFound();
        $this->postJson($item.'/accept', [], self::ORIGIN + ['X-Expected-Account' => $other->id])->assertNotFound();
        $this->actingAs($recipient)->getJson($path, ['X-Expected-Account' => $recipient->id])->assertOk()->assertJsonCount(1, 'data');
        foreach ([$path, $item] as $read) {
            $this->getJson($read)->assertConflict();
            $this->getJson($read, ['X-Expected-Account' => $other->id])->assertConflict();
        }
        $this->getJson($item, ['X-Expected-Account' => $recipient->id])->assertOk()->assertJsonPath('data.status', 'pending')->assertJsonPath('data.inviter_name', $admin->name)
            ->assertJsonMissingPath('data.email')->assertJsonMissingPath('data.token');
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $team, 'user_id' => $recipient->id]);

        $this->postJson($item.'/accept', [], self::ORIGIN)->assertConflict();
        $this->postJson($item.'/accept', [], self::ORIGIN + ['X-Expected-Account' => $recipient->id])->assertNoContent();
        $this->getJson($item, ['X-Expected-Account' => $recipient->id])->assertOk()->assertJsonPath('data.status', 'accepted');
        $this->postJson($item.'/decline', [], self::ORIGIN + ['X-Expected-Account' => $recipient->id])->assertConflict();
        $this->assertDatabaseHas('team_memberships', ['team_id' => $team, 'user_id' => $recipient->id]);
        $this->assertDatabaseMissing('model_has_roles', ['team_id' => $team, 'model_id' => $recipient->id]);
    }

    public function test_private_invitation_binding_fails_closed_after_email_change_or_expiry(): void
    {
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $recipient = User::factory()->create();
        $this->artisan('sync:settings')->assertSuccessful();
        InstanceSettings::set('team_direct_add', false);
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $this->actingAs($admin)->postJson('/api/v1/team-administration/'.$team.'/invitations',
            ['email' => $recipient->email, 'password' => self::PASSWORD], self::ORIGIN)->assertAccepted();
        $id = DB::table('notifications')->sole()->id;
        $path = '/api/v1/auth/team-invitations/in-app/'.$id;
        $original = $recipient->email;
        $recipient->forceFill(['email' => 'replacement@example.test'])->saveOrFail();
        $this->actingAs($recipient)->getJson($path, ['X-Expected-Account' => $recipient->id])->assertNotFound();
        $recipient->forceFill(['email' => $original])->saveOrFail();
        DB::table('team_invitations')->where('in_app_id', $id)->update(['expires_at' => now('UTC')->subSecond()]);
        $this->getJson($path, ['X-Expected-Account' => $recipient->id])->assertOk()->assertJsonPath('data.status', 'expired');
        $this->postJson($path.'/decline', [], self::ORIGIN + ['X-Expected-Account' => $recipient->id])->assertConflict();
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $team, 'user_id' => $recipient->id]);
    }
}
