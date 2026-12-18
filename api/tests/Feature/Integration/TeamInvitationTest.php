<?php

namespace Tests\Feature\Integration;

use App\Actions\Teams\ManageTeamInvitations;
use App\Actions\Teams\ReviewTeamInvitations;
use App\Actions\Teams\SendTeamInvitation;
use App\Jobs\Auth\DeliverTeamInvitation;
use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
use App\Platform\Settings\InstanceSettings;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;
use Spatie\Activitylog\Actions\LogActivityAction;
use Spatie\Activitylog\Models\Activity;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class TeamInvitationTest extends TestCase
{
    use FreshPermissionSchema;

    private const string PASSWORD = 'password';

    public function test_teams_off_does_not_create_invitation_storage(): void
    {
        config(['permission.teams' => false]);
        $this->migratePermissionSchema();

        $this->assertFalse(Schema::hasTable('teams'));
        $this->assertFalse(Schema::hasTable('team_invitations'));
        $this->assertFalse(Schema::hasTable('team_user_import_runs'));
        $this->assertFalse(Schema::hasTable('user_import_runs'));
    }

    public function test_invite_is_opaque_and_database_jobs_hold_only_encrypted_proofs(): void
    {
        [$actor, $design, $support] = $this->setupTeams();
        $otherAccount = User::factory()->create(['email' => 'other@example.test']);
        DB::table('team_memberships')->insert(['team_id' => $support, 'user_id' => $otherAccount->id]);
        $service = app(ManageTeamInvitations::class);
        $service->invite($design, $actor->id, 'other@example.test', 'issue-test-1', self::PASSWORD, null);
        $service->invite($design, $actor->id, 'new@example.test', 'issue-test-2', self::PASSWORD, null);

        $this->assertDatabaseCount('users', 2);
        $this->assertDatabaseCount('team_memberships', 2);
        $this->assertFalse(Schema::hasTable('team_user_import_runs'));
        $this->assertDatabaseCount('team_invitations', 2);
        $this->assertDatabaseCount('audit_log', 2);
        $audits = AuditLog::query()->where('event', 'team_invitation_issued')->orderBy('id')->get();
        $this->assertCount(2, $audits);
        foreach ($audits as $index => $audit) {
            $this->assertNull($audit->subject_id);
            $this->assertSame($design, $audit->team_id);
            $this->assertSame(['request_id' => 'issue-test-'.($index + 1), 'issuer_scope' => 'team'], $audit->properties->all());
        }
        $payloads = DB::table('jobs')->where('queue', DeliverTeamInvitation::QUEUE)->pluck('payload');
        $this->assertCount(2, $payloads);
        foreach ($payloads as $payload) {
            $this->assertStringNotContainsString('@example.test', $payload);
            $this->assertStringNotContainsString('token=', $payload);
            $this->assertInstanceOf(DeliverTeamInvitation::class, $this->decryptJob($payload));
        }

        $service->invite($design, $actor->id, 'other@example.test', 'issue-duplicate', self::PASSWORD, null);
        $this->assertDatabaseCount('audit_log', 2);
        $this->assertDatabaseCount('jobs', 2);
        $this->assertDatabaseCount('team_invitations', 2);
    }

    public function test_issue_rolls_back_proof_and_job_when_audit_cannot_be_saved(): void
    {
        [$issuer, $team] = $this->setupTeams();
        $this->mock(LogActivityAction::class)->shouldReceive('execute')->once()->andReturn(new Activity);

        try {
            app(ManageTeamInvitations::class)->invite($team, $issuer->id, 'target@example.test', 'audit-failed', self::PASSWORD, null);
            $this->fail('Issuing without the required audit must fail.');
        } catch (\LogicException $error) {
            $this->assertSame('Team invitation issued audit record was not written.', $error->getMessage());
        }

        $this->assertDatabaseCount('team_invitations', 0);
        $this->assertDatabaseCount('audit_log', 0);
        $this->assertDatabaseCount('jobs', 0);
    }

    public function test_acceptance_requires_active_matching_account_and_adds_only_membership(): void
    {
        [$issuer, $team, $other] = $this->setupTeams();
        $recipient = User::factory()->create(['email' => 'target@example.test']);
        $different = User::factory()->create(['email' => 'separate@example.test']);
        DB::table('team_memberships')->insert(['team_id' => $other, 'user_id' => $recipient->id]);
        $service = app(ManageTeamInvitations::class);
        $service->invite($team, $issuer->id, $recipient->email, 'issue-test', self::PASSWORD, null);
        $job = $this->decryptJob(DB::table('jobs')->value('payload'));
        $transport = new class implements SendTeamInvitation
        {
            public string $url = '';

            public function handle(string $email, string $url): string
            {
                $this->url = $url;

                return 'test';
            }
        };
        $job->handle($service, $transport);
        $this->assertStringStartsWith('http://localhost/accept-team-invitation#token=', $transport->url);
        $token = substr((string) parse_url($transport->url, PHP_URL_FRAGMENT), strlen('token='));
        $tokenDigest = hash('sha256', $token);
        $this->assertDatabaseHas('team_invitations', ['team_id' => $team, 'token_digest' => $tokenDigest]);

        $this->assertRejected($service, $different->id, $token);
        $recipient->forceFill(['requires_setup' => true])->save();
        $this->assertRejected($service, $recipient->id, $token);
        $recipient->forceFill(['requires_setup' => false, 'email_verified_at' => null, 'is_disabled' => true])->save();
        $this->assertRejected($service, $recipient->id, $token);
        $recipient->forceFill(['is_disabled' => false])->save();
        $before = $recipient->fresh()->getAttributes();

        config(['app.url' => 'http://127.0.0.1']);
        $this->assertRejected($service, $recipient->id, $token);
        config(['app.url' => 'http://localhost']);
        DB::table('teams')->where('id', $team)->update(['archived_at' => now()]);
        $this->assertRejected($service, $recipient->id, $token);
        DB::table('teams')->where('id', $team)->update(['archived_at' => null]);

        $membership = ['team_id' => $team, 'user_id' => $issuer->id];
        DB::table('team_memberships')->where($membership)->delete();
        $this->assertRejected($service, $recipient->id, $token);
        DB::table('team_memberships')->insert($membership);

        $service->accept($recipient->id, $token, 'request-test');
        $this->assertSame($before, $recipient->fresh()->getAttributes());
        $this->assertDatabaseHas('team_memberships', ['team_id' => $team, 'user_id' => $recipient->id]);
        $this->assertDatabaseMissing('model_has_roles', ['model_id' => $recipient->id]);
        $this->assertDatabaseHas('audit_log', ['event' => 'team_invitation_accepted', 'subject_id' => $recipient->id]);
        $this->assertRejected($service, $recipient->id, $token);
    }

    public function test_review_revokes_only_pending_invitation_and_preserves_legacy_privacy(): void
    {
        [$issuer, $team, $other] = $this->setupTeams();
        $recipient = User::factory()->create(['email' => 'target@example.test', 'email_verified_at' => null]);
        $sender = app(ManageTeamInvitations::class);
        $review = app(ReviewTeamInvitations::class);
        $sender->invite($team, $issuer->id, $recipient->email, 'issue-test', self::PASSWORD, null);
        $stored = DB::table('team_invitations')->where('team_id', $team)->first();
        $job = $this->decryptJob(DB::table('jobs')->value('payload'));
        $transport = new class implements SendTeamInvitation
        {
            public string $url = '';

            public function handle(string $email, string $url): string
            {
                $this->url = $url;

                return 'test';
            }
        };
        $job->handle($sender, $transport);
        $token = substr((string) parse_url($transport->url, PHP_URL_FRAGMENT), strlen('token='));

        $this->assertFalse($review->allowed($recipient, $team));
        $this->assertFalse($review->allowed($issuer, $other));
        $pending = $review->listing($issuer, $team, 'pending', 1)['data'][0];
        $this->assertSame($stored->admin_id, $pending['id']);
        $this->assertNull($pending['recipient_name']);
        $this->assertTrue($pending['can_revoke']);
        foreach (['recipient_digest', 'token_digest', 'email', 'in_app_id'] as $secret) {
            $this->assertArrayNotHasKey($secret, $pending);
        }
        // Membership might have been added by a different workflow since the invitation was issued.
        DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $recipient->id]);
        try {
            $review->revoke($issuer->id, $team, $stored->admin_id, '   ');
            $this->fail('A whitespace-only reason must be rejected.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('reason', $exception->errors());
        }
        $revoked = $review->revoke($issuer->id, $team, $stored->admin_id, '  Duplicate request.  ');
        $this->assertSame('revoked', $revoked['status']);
        $this->assertSame('Duplicate request.', $revoked['revocation_reason']);
        $this->assertFalse($revoked['can_revoke']);
        $this->assertSame([$revoked], $review->listing($issuer, $team, 'revoked', 1)['data']);
        $this->assertDatabaseHas('team_memberships', ['team_id' => $team, 'user_id' => $recipient->id]);
        $this->assertRejected($sender, $recipient->id, $token);

        $sender->invite($team, $issuer->id, $recipient->email, 'new-test', self::PASSWORD, null);
        $this->assertDatabaseCount('team_invitations', 2);
        $this->assertDatabaseHas('team_invitations', ['admin_id' => $stored->admin_id, 'revocation_reason' => 'Duplicate request.']);
    }

    /** @return array{User, string, string} */
    private function setupTeams(): array
    {
        config([
            'permission.teams' => true, 'app.url' => 'http://localhost',
            'auth.team_invitations.local_preview' => true, 'queue.default' => 'database',
            'auth.access.team_workspace_enabled' => true, 'auth.access.team_member_admission_allowed' => true,
        ]);
        $this->migratePermissionSchema();
        InstallationState::create(true);
        InstallationState::markCatalogReady(now('UTC')->toDateTimeString());
        $this->artisan('sync:settings')->assertSuccessful();
        InstanceSettings::set('team_direct_add', false);
        $team = $this->insertTeamFixture(['slug' => 'design', 'name' => 'Design']);
        $other = $this->insertTeamFixture(['slug' => 'other', 'name' => 'Other']);
        $actor = User::factory()->create();
        DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $actor->id]);
        $role = Role::create(['team_id' => $team, 'name' => 'recruiter', 'guard_name' => 'web']);
        foreach ([PermissionCatalog::ACCESS, PermissionCatalog::INVITE_MEMBER] as $permission) {
            $role->givePermissionTo(Permission::findOrCreate($permission, 'web'));
        }
        DB::table('model_has_roles')->insert([
            'team_id' => $team, 'role_id' => $role->id, 'model_id' => $actor->id, 'model_type' => $actor->getMorphClass(),
        ]);

        return [$actor, $team, $other];
    }

    private function assertRejected(ManageTeamInvitations $service, string $recipient, string $token): void
    {
        try {
            $service->accept($recipient, $token, 'request-test');
            $this->fail('Expected a generic invalid invitation.');
        } catch (ValidationException $error) {
            $this->assertSame(['token' => [__('invitations.invalid')]], $error->errors());
        }
    }

    private function decryptJob(string $payload): DeliverTeamInvitation
    {
        $data = json_decode($payload, true, flags: JSON_THROW_ON_ERROR);
        $job = unserialize(decrypt($data['data']['command']), ['allowed_classes' => [DeliverTeamInvitation::class]]);
        $this->assertInstanceOf(DeliverTeamInvitation::class, $job);

        return $job;
    }
}
