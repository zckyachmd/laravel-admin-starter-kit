<?php

namespace Tests\Feature\Integration;

use App\Actions\Auth\SendMemberInvitation;
use App\Actions\Teams\ManageTeamInvitations;
use App\Jobs\Auth\DeliverTeamInvitation;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class TeamInvitationTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_import_is_opaque_and_database_jobs_hold_only_encrypted_proofs(): void
    {
        [$actor, $design, $support] = $this->setupTeams();
        $otherAccount = User::factory()->create(['email' => 'other@example.test']);
        DB::table('team_memberships')->insert(['team_id' => $support, 'user_id' => $otherAccount->id]);
        $service = app(ManageTeamInvitations::class);
        $rows = [
            ['line' => 2, 'data' => ['name' => 'Other team', 'email' => 'other@example.test'], 'errors' => []],
            ['line' => 3, 'data' => ['name' => 'New account', 'email' => 'new@example.test'], 'errors' => []],
            ['line' => 4, 'data' => null, 'errors' => ['invalid_email']],
        ];
        $result = $service->import($design, $actor->id, $rows);

        $this->assertSame(['batch_id' => 1, 'submitted' => 2, 'rejected' => 1], $result);
        $this->assertDatabaseCount('users', 2);
        $this->assertDatabaseCount('team_memberships', 2);
        $this->assertDatabaseHas('team_user_import_runs', ['team_id' => $design, 'submitted' => 2, 'rejected' => 1]);
        $this->assertDatabaseCount('team_invitations', 2);
        DB::table('team_user_import_runs')->insert([
            'team_id' => $support, 'actor_id' => $otherAccount->id, 'submitted' => 100, 'rejected' => 1, 'created_at' => now('UTC'),
        ]);
        $history = $service->importHistory($design, $actor->id);
        $this->assertCount(1, $history);
        $this->assertSame(['id', 'submitted', 'rejected', 'created_at'], array_keys($history[0]));
        $this->assertSame(2, $history[0]['submitted']);
        try {
            $service->importHistory($support, $actor->id);
            $this->fail('Cross-team batch history must not be available.');
        } catch (HttpException $error) {
            $this->assertSame(403, $error->getStatusCode());
        }
        $payloads = DB::table('jobs')->where('queue', DeliverTeamInvitation::QUEUE)->pluck('payload');
        $this->assertCount(2, $payloads);
        foreach ($payloads as $payload) {
            $this->assertStringNotContainsString('@example.test', $payload);
            $this->assertStringNotContainsString('token=', $payload);
            $this->assertInstanceOf(DeliverTeamInvitation::class, $this->decryptJob($payload));
        }

        $service->invite($design, $actor->id, 'other@example.test');
        $this->assertDatabaseCount('jobs', 2);
        $this->assertDatabaseCount('team_invitations', 2);
    }

    public function test_acceptance_requires_verified_matching_account_and_adds_only_membership(): void
    {
        [$issuer, $team, $other] = $this->setupTeams();
        $recipient = User::factory()->create(['email' => 'target@example.test', 'email_verified_at' => null]);
        $different = User::factory()->create(['email' => 'separate@example.test']);
        DB::table('team_memberships')->insert(['team_id' => $other, 'user_id' => $recipient->id]);
        $service = app(ManageTeamInvitations::class);
        $service->invite($team, $issuer->id, $recipient->email);
        $job = $this->decryptJob(DB::table('jobs')->value('payload'));
        $transport = new class implements SendMemberInvitation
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
        $this->assertRejected($service, $recipient->id, $token);
        $recipient->forceFill(['email_verified_at' => now(), 'is_disabled' => true])->save();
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

    /** @return array{User, int, int} */
    private function setupTeams(): array
    {
        config([
            'permission.teams' => true, 'app.url' => 'http://localhost',
            'auth.invitations.local_preview' => true, 'queue.default' => 'database',
        ]);
        $this->migratePermissionSchema();
        InstallationState::create(true);
        InstallationState::markCatalogReady(now('UTC')->toDateTimeString());
        $team = DB::table('teams')->insertGetId(['slug' => 'design', 'name' => 'Design']);
        $other = DB::table('teams')->insertGetId(['slug' => 'other', 'name' => 'Other']);
        $actor = User::factory()->create();
        DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $actor->id]);
        $role = Role::create(['team_id' => $team, 'name' => 'recruiter', 'guard_name' => 'web']);
        foreach ([PermissionCatalog::ACCESS, PermissionCatalog::IMPORT_USERS, PermissionCatalog::INVITE_MEMBER] as $permission) {
            $role->givePermissionTo(Permission::findOrCreate($permission, 'web'));
        }
        DB::table('model_has_roles')->insert([
            'team_id' => $team, 'role_id' => $role->id, 'model_id' => $actor->id, 'model_type' => $actor->getMorphClass(),
        ]);

        return [$actor, $team, $other];
    }

    private function assertRejected(ManageTeamInvitations $service, int $recipient, string $token): void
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
