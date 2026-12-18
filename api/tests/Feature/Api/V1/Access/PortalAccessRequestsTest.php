<?php

namespace Tests\Feature\Api\V1\Access;

use App\Actions\Access\ManageUserAccessRequests;
use App\Events\NotificationCreated;
use App\Jobs\Notifications\WriteNotificationInbox;
use App\Models\User;
use App\Models\UserAccessRequest;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Fortify\Actions\EnableTwoFactorAuthentication;
use Laravel\Fortify\Fortify;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class PortalAccessRequestsTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'Disposable access request fixture passphrase';

    private const OWN = '/api/v1/auth/access-request';

    private const ADMIN = '/api/v1/access-requests';

    protected function setUp(): void
    {
        parent::setUp();
        $this->app->instance('env', 'local');
        config(['session.driver' => 'database', 'session.secure' => true]);
    }

    public function test_requester_only_reads_own_latest_and_admin_resolution_never_grants_access(): void
    {
        $admin = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $member = $this->member(['email_verified_at' => null]);
        $other = $this->member();
        $adminCookies = $this->login($admin);
        $memberCookies = $this->login($member);
        $otherCookies = $this->login($other);

        $this->browser('GET', self::OWN, $adminCookies)->assertForbidden();
        $this->browser('GET', '/api/v1/auth/session', $memberCookies)->assertForbidden();
        $this->browser('GET', '/api/v1/users', $memberCookies)->assertForbidden();
        $this->browser('GET', self::OWN, $memberCookies)->assertExactJson(['data' => null, 'can_request_team' => false]);
        $this->browser('POST', self::OWN, $memberCookies, ['reason' => 'missing token'], false)->assertStatus(419);
        $this->browser('POST', self::OWN, $memberCookies, ['reason' => str_repeat('x', 501)])->assertUnprocessable();
        $created = $this->browser('POST', self::OWN, $memberCookies, ['reason' => '  Tugas operasional Portal.  ', 'user_id' => $other->id])
            ->assertCreated()->assertJsonPath('data.reason', 'Tugas operasional Portal.')
            ->assertJsonPath('data.status', 'pending')->assertJsonMissingPath('data.user');
        $id = $created->json('data.id');
        $this->browser('GET', self::OWN.'?user_id='.$other->id, $memberCookies)->assertJsonPath('data.id', $id);
        $this->browser('GET', self::OWN.'?user_id='.$member->id, $otherCookies)->assertExactJson(['data' => null, 'can_request_team' => false]);
        $this->browser('POST', self::OWN, $memberCookies, ['reason' => 'another reason'])->assertConflict();

        $resolve = self::ADMIN.'/'.$id.'/resolve';
        $this->browser('GET', self::ADMIN, $memberCookies)->assertForbidden();
        $this->browser('POST', $resolve, $otherCookies)->assertForbidden();
        $this->browser('GET', self::ADMIN, $adminCookies)->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.user.id', $member->id)
            ->assertJsonPath('data.0.user.email_verified', false)->assertJsonMissingPath('data.0.user.email_verified_at')
            ->assertJsonPath('meta.total', 1);
        $this->browser('GET', self::ADMIN.'?status=all', $adminCookies)->assertUnprocessable();
        $this->browser('POST', $resolve, $adminCookies, [], false)->assertStatus(419);
        $this->browser('POST', $resolve, $adminCookies, bind: false)->assertConflict();
        $this->browser('POST', $resolve, $adminCookies)->assertOk()->assertJsonPath('data.status', 'resolved')->assertJsonPath('data.user.email_verified', false);
        $this->browser('POST', $resolve, $adminCookies)->assertConflict();
        $this->browser('GET', self::ADMIN, $adminCookies)->assertJsonCount(0, 'data');
        $this->browser('GET', self::ADMIN.'?status=resolved', $adminCookies)->assertJsonPath('data.0.id', $id);
        $this->browser('GET', self::OWN, $memberCookies)->assertJsonPath('data.status', 'resolved')->assertJsonMissingPath('data.user');
        $this->browser('GET', '/api/v1/auth/session', $memberCookies)->assertForbidden();
        $this->assertFalse($member->refresh()->is_admin);
        $this->assertFalse($member->can('access-admin'));

        $second = $this->browser('POST', self::OWN, $memberCookies, ['reason' => 'Permintaan baru.'])
            ->assertCreated()->assertJsonPath('data.status', 'pending')->json('data.id');
        $this->assertNotSame($id, $second);
        $this->browser('GET', self::OWN, $memberCookies)->assertJsonPath('data.id', $second);
        $this->assertDatabaseHas('audit_log', ['properties->access_request_id' => $id, 'subject_id' => $member->id, 'causer_id' => $member->id, 'event' => 'portal_access_request.submitted']);
        $this->assertDatabaseHas('audit_log', ['properties->access_request_id' => $id, 'subject_id' => $member->id, 'causer_id' => $admin->id, 'event' => 'portal_access_request.resolved']);
        $this->assertSame(3, DB::table('audit_log')->whereLike('event', 'portal_access_request.%')->count());

        $adminId = $admin->id;
        $admin->delete();
        $this->assertDatabaseMissing('users', ['id' => $adminId]);
        $this->assertDatabaseHas('audit_log', ['properties->access_request_id' => $id, 'causer_id' => $adminId, 'event' => 'portal_access_request.resolved']);
        $member->delete();
        $this->assertDatabaseEmpty('user_access_requests');
        $this->assertSame(3, DB::table('audit_log')->whereLike('event', 'portal_access_request.%')->count());
    }

    public function test_enabled_account_must_finish_real_totp_before_applying_without_portal_access(): void
    {
        $this->createPortalAdmin();
        $member = $this->member();
        app(EnableTwoFactorAuthentication::class)($member);
        $secret = Fortify::currentEncrypter()->decrypt($member->refresh()->two_factor_secret);
        $member->forceFill(['two_factor_confirmed_at' => now()])->save();
        $guest = $this->cookies($this->browser('GET', '/api/v1/auth/csrf')->assertNoContent());
        $this->browser('GET', self::OWN, $guest)->assertUnauthorized();
        $this->browser('POST', self::OWN, $guest, ['reason' => 'pending'])->assertUnauthorized();

        $pending = $this->cookies($this->browser('POST', '/api/v1/auth/login', $guest, [
            'email' => $member->email, 'password' => self::PASSWORD,
        ])->assertOk()->assertJsonPath('two_factor', true));
        $this->browser('GET', self::OWN, $pending)->assertUnauthorized();
        $this->browser('POST', self::OWN, $pending, ['reason' => 'pending'])->assertUnauthorized();
        $this->browser('POST', '/api/v1/auth/two-factor-challenge', $pending, ['code' => 'wrong'])->assertUnprocessable();
        $confirmed = $this->cookies($this->browser('POST', '/api/v1/auth/two-factor-challenge', $pending, [
            'code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertNoContent());
        $this->browser('GET', '/api/v1/auth/session', $confirmed)->assertForbidden();
        $this->browser('GET', '/api/v1/users', $confirmed)->assertForbidden();
        $this->browser('POST', self::OWN, $confirmed, ['reason' => 'Akun valid tanpa akses Portal.'])->assertCreated();
    }

    public function test_active_session_cannot_request_after_disable_or_during_catalog_unavailability(): void
    {
        $this->createPortalAdmin();
        $member = $this->member();
        $cookies = $this->login($member);
        $this->clearInstallationReadiness();
        $this->browser('GET', self::OWN, $cookies)->assertServiceUnavailable();
        $this->browser('POST', self::OWN, $cookies, ['reason' => 'Not ready'])->assertServiceUnavailable();
        $member->forceFill(['is_disabled' => true])->save();
        $this->browser('GET', self::OWN, $cookies)->assertForbidden();
        $this->browser('POST', self::OWN, $cookies, ['reason' => 'Disabled'])->assertForbidden();
        $pendingSetup = $this->member(['requires_setup' => true]);
        $guest = $this->cookies($this->browser('GET', '/api/v1/auth/csrf')->assertNoContent());
        $this->browser('POST', '/api/v1/auth/login', $guest, ['email' => $pendingSetup->email, 'password' => self::PASSWORD])
            ->assertUnprocessable();
        $this->assertDatabaseEmpty('user_access_requests');
    }

    public function test_requests_are_rate_limited_and_portal_access_alone_cannot_manage_them(): void
    {
        $admin = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $adminCookies = $this->login($admin);
        $memberCookies = $this->login($this->member());
        $id = $this->browser('POST', self::OWN, $memberCookies, ['reason' => 'Request.'])->assertCreated()->json('data.id');
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->browser('POST', self::OWN, $memberCookies, ['reason' => 'Again.'])->assertConflict();
        }
        $this->browser('POST', self::OWN, $memberCookies, ['reason' => 'Wait.'])->assertTooManyRequests();

        Role::query()->where('name', 'super-admin')->sole()->revokePermissionTo(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $this->browser('GET', '/api/v1/auth/session', $adminCookies)->assertOk();
        $this->browser('GET', self::ADMIN, $adminCookies)->assertForbidden();
        $this->browser('POST', self::ADMIN.'/'.$id.'/resolve', $adminCookies)->assertForbidden();
    }

    public function test_notification_inbox_is_review_gated_owner_only_and_idempotent(): void
    {
        Event::fake([NotificationCreated::class]);
        $reviewer = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $secondReviewer = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $this->createPortalAdmin(['is_disabled' => true]);
        $this->createPortalAdmin(['requires_setup' => true]);
        User::factory()->create(['is_admin' => true]); // No reconciled Spatie role.
        if (config('permission.teams') === true) {
            $outsideTeam = User::factory()->create();
            DB::table('team_memberships')->insert(['user_id' => $outsideTeam->id, 'team_id' => DB::table('teams')->where('slug', 'default')->value('id')]);
        }
        $requester = $this->member();
        $reviewerCookies = $this->login($reviewer);
        $secondCookies = $this->login($secondReviewer);
        $requesterCookies = $this->login($requester);
        $inbox = '/api/v1/notifications';

        $this->browser('GET', $inbox)->assertUnauthorized();
        $this->browser('GET', $inbox, $requesterCookies)->assertForbidden();
        $this->browser('GET', $inbox, $reviewerCookies)->assertExactJson(['data' => [], 'meta' => ['unread_count' => 0, 'next_cursor' => null]]);
        $this->browser('POST', self::OWN, $requesterCookies, ['reason' => 'Private synthetic request.'])->assertCreated();
        $this->browser('POST', self::OWN, $requesterCookies, ['reason' => 'Duplicate pending.'])->assertConflict();

        $this->assertDatabaseEmpty('notifications');
        $this->assertDatabaseCount('jobs', 1);
        $job = Queue::connection('database')->pop(WriteNotificationInbox::QUEUE);
        $this->assertNotNull($job);
        $job->fire();
        $this->assertDatabaseCount('notifications', 2);
        Event::assertDispatchedTimes(NotificationCreated::class, 2);
        $id = $this->browser('GET', $inbox.'?user_id='.$secondReviewer->id, $reviewerCookies)->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('meta.unread_count', 1)
            ->assertJsonPath('data.0.type', 'portal_access_request_submitted')->assertJsonPath('data.0.read_at', null)
            ->assertJsonMissingPath('data.0.payload')->assertJsonMissingPath('data.0.reason')
            ->assertJsonMissingPath('data.0.user_id')->json('data.0.id');
        $this->assertDatabaseHas('notifications', ['id' => $id, 'notifiable_id' => $reviewer->id, 'data' => '[]']);
        Event::assertDispatched(NotificationCreated::class, fn (NotificationCreated $event): bool => $event->notificationId === $id && $event->recipientId === $reviewer->id && $event->type === 'portal_access_request_submitted');

        $read = $inbox.'/'.$id.'/read';
        $this->browser('PATCH', $read, $requesterCookies)->assertForbidden();
        $this->browser('PATCH', $read, $secondCookies)->assertNotFound();
        $this->browser('PATCH', $read, $reviewerCookies, [], false)->assertStatus(419);
        $timestamp = $this->browser('PATCH', $read, $reviewerCookies)->assertOk()->json('data.read_at');
        $this->assertIsString($timestamp);
        $this->travel(2)->seconds();
        $this->browser('PATCH', $read, $reviewerCookies)->assertOk()->assertJsonPath('data.read_at', $timestamp);
        $this->browser('GET', $inbox, $reviewerCookies)->assertJsonPath('meta.unread_count', 0);
        $this->browser('GET', $inbox, $secondCookies)->assertJsonPath('meta.unread_count', 1);
        $this->assertFalse($requester->fresh()->can('access-admin'));

        Role::query()->where('name', 'super-admin')->sole()->revokePermissionTo(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $this->browser('GET', '/api/v1/auth/session', $reviewerCookies)->assertOk();
        // The export grant still opens the instance inbox; it cannot disclose access-request rows.
        $this->browser('GET', $inbox, $reviewerCookies)->assertOk()->assertJsonCount(0, 'data')
            ->assertJsonPath('meta.unread_count', 0);
        $this->browser('PATCH', $read, $reviewerCookies)->assertNotFound();
        $reviewer->delete();
        $this->assertDatabaseMissing('notifications', ['id' => $id]);
    }

    public function test_notification_write_rolls_back_with_the_request_and_inbox_stays_bounded(): void
    {
        Event::fake([NotificationCreated::class]);
        $reviewer = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $requester = $this->member();

        try {
            DB::transaction(function () use ($requester): void {
                app(ManageUserAccessRequests::class)->submit($requester, 'Private synthetic request.');
                $this->assertDatabaseEmpty('notifications');
                $this->assertDatabaseCount('jobs', 1);
                throw new \RuntimeException('Abort fixture transaction.');
            });
            $this->fail('Expected fixture rollback.');
        } catch (\RuntimeException $exception) {
            $this->assertSame('Abort fixture transaction.', $exception->getMessage());
        }
        $this->assertDatabaseEmpty('notifications');
        $this->assertDatabaseEmpty('user_access_requests');
        $this->assertDatabaseEmpty('jobs');
        $this->assertDatabaseEmpty('notification_dispatches');
        Event::assertNotDispatched(NotificationCreated::class);

        foreach (range(0, 29) as $offset) {
            $latest = (string) Str::uuid();
            $reviewer->notifications()->create([
                'id' => $latest,
                'type' => 'portal_access_request_submitted',
                'data' => [],
                'created_at' => now()->addSeconds($offset),
            ]);
        }
        $this->browser('GET', '/api/v1/notifications', $this->login($reviewer))->assertOk()
            ->assertJsonCount(25, 'data')->assertJsonPath('meta.unread_count', 30)->assertJsonPath('data.0.id', $latest);
    }

    public function test_unique_pending_slot_enforced_by_database(): void
    {
        $member = $this->member();
        $fields = ['user_id' => $member->id, 'pending_user_id' => $member->id, 'reason' => 'Test', 'requested_at' => now()];
        UserAccessRequest::query()->insert($fields);
        $this->expectException(UniqueConstraintViolationException::class);
        UserAccessRequest::query()->insert($fields);
    }

    public function test_workspace_with_team_requests_disabled_keeps_only_instance_requests_available(): void
    {
        config(['auth.access.team_workspace_enabled' => true, 'auth.access.team_requests_allowed' => false]);
        $this->createPortalAdmin(['password' => self::PASSWORD]);
        $member = $this->member();
        $cookies = $this->login($member);
        $teamPublicId = (string) Str::uuid7();
        DB::table('teams')->insert(['id' => $teamPublicId, 'slug' => 'alpha', 'name' => 'Alpha']);

        $this->browser('GET', self::OWN, $cookies)->assertOk()->assertExactJson([
            'data' => null,
            'can_request_team' => false,
            'can_request_instance' => true,
            'request_eligibility' => 'eligible',
            'team_requests' => [],
        ]);
        $this->browser('GET', self::OWN.'/teams', $cookies)->assertNotFound();
        $this->browser('POST', self::OWN, $cookies, ['team_ids' => [$teamPublicId], 'reason' => 'Team request'])->assertNotFound();
        $this->assertDatabaseEmpty('user_access_requests');
        $this->browser('POST', self::OWN, $cookies, ['reason' => 'Instance request'])->assertCreated();
        $this->assertDatabaseHas('user_access_requests', ['user_id' => $member->id, 'team_id' => null]);
    }

    public function test_team_search_reports_own_pending_status_beyond_the_history_limit(): void
    {
        config(['auth.access.team_requests_allowed' => true]);
        Route::middleware('api')->prefix('api')->group(base_path('routes/api.php'));
        $this->createPortalAdmin(['password' => self::PASSWORD]);
        $requester = $this->member();
        $other = $this->member();
        $teamPublicId = (string) Str::uuid7();
        DB::table('teams')->insert(['id' => $teamPublicId, 'slug' => 'old-pending', 'name' => 'Old pending']);
        $cookies = $this->login($requester);
        $otherCookies = $this->login($other);
        $this->browser('GET', self::OWN.'/teams?q=old', $cookies)->assertOk()->assertJsonPath('data.0.has_pending_request', false);

        // A different session for the same account submits after the search.
        $this->browser('POST', self::OWN, $this->login($requester), ['team_ids' => [$teamPublicId], 'reason' => 'Pending request'])->assertCreated();
        for ($index = 0; $index < 51; $index++) {
            $newer = $this->insertTeamFixture(['slug' => 'recent-'.$index, 'name' => 'Recent '.$index]);
            UserAccessRequest::query()->insert([
                'user_id' => $requester->id, 'team_id' => $newer, 'scope_key' => $newer,
                'reason' => 'Recent resolved request', 'requested_at' => now(), 'resolved_at' => now(),
            ]);
        }
        $history = $this->browser('GET', self::OWN, $cookies)->assertOk()->assertJsonCount(50, 'team_requests');
        $this->assertNotContains($teamPublicId, array_column($history->json('team_requests'), 'team_id'));
        $this->browser('POST', self::OWN, $cookies, ['team_ids' => [$teamPublicId], 'reason' => 'Stale selection'])->assertConflict();
        $this->browser('GET', self::OWN.'/teams?q=old', $cookies)->assertOk()
            ->assertJsonPath('data', [['id' => $teamPublicId, 'name' => 'Old pending', 'has_pending_request' => true]]);
        $this->browser('GET', self::OWN.'/teams?q=old', $otherCookies)->assertOk()
            ->assertJsonPath('data', [['id' => $teamPublicId, 'name' => 'Old pending', 'has_pending_request' => false]]);
    }

    public function test_configured_team_requests_are_atomic_and_cannot_be_reviewed_across_scopes(): void
    {
        config(['auth.access.team_requests_allowed' => true]);
        Route::middleware('api')->prefix('api')->group(base_path('routes/api.php'));
        $admin = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $requester = $this->member();
        $firstPublicId = (string) Str::uuid7();
        $first = $firstPublicId;
        DB::table('teams')->insert(['id' => $firstPublicId, 'slug' => 'alpha', 'name' => 'Alpha']);
        $secondPublicId = (string) Str::uuid7();
        DB::table('teams')->insert(['id' => $secondPublicId, 'slug' => 'beta', 'name' => 'Beta']);
        $archivedPublicId = (string) Str::uuid7();
        DB::table('teams')->insert(['id' => $archivedPublicId, 'slug' => 'archived', 'name' => 'Archive', 'archived_at' => now()]);
        $teamRole = Role::create(['name' => 'reviewer', 'guard_name' => 'web', 'team_id' => $first]);
        $teamRole->givePermissionTo(Permission::findByName(PermissionCatalog::ACCESS, 'web'),
            Permission::findByName(PermissionCatalog::CHANGE_MEMBER_STATUS, 'web'));
        DB::table('team_memberships')->insert(['team_id' => $first, 'user_id' => $admin->id]);
        DB::table('model_has_roles')->insert([
            'team_id' => $first, 'role_id' => $teamRole->id, 'model_id' => $admin->id, 'model_type' => $admin->getMorphClass(),
        ]);
        $adminCookies = $this->login($admin);
        $cookies = $this->login($requester);
        $this->browser('GET', self::OWN, $adminCookies)->assertOk()->assertJsonPath('can_request_instance', false)->assertJsonPath('can_request_team', false);
        $this->browser('GET', self::OWN.'/teams?q=ALPHA', $adminCookies)->assertOk()->assertJsonCount(0, 'data');
        $this->browser('GET', self::OWN.'/teams?q=ALPHA', $cookies)->assertOk()
            ->assertJsonPath('data', [['id' => $firstPublicId, 'name' => 'Alpha', 'has_pending_request' => false]]);
        $this->browser('GET', self::OWN.'/teams?q=archive', $cookies)->assertOk()->assertJsonCount(0, 'data');
        $this->browser('POST', self::OWN, $cookies, ['team_ids' => [$firstPublicId, $archivedPublicId], 'reason' => 'Denied'])
            ->assertUnprocessable()->assertJsonValidationErrors('team_ids');
        $this->assertDatabaseEmpty('user_access_requests');

        $created = $this->browser('POST', self::OWN, $cookies, ['team_ids' => [$secondPublicId, $firstPublicId], 'reason' => 'Two teams'])
            ->assertCreated()->assertJsonPath('team_requests.0.team_id', $firstPublicId)
            ->assertJsonPath('team_requests.1.team_id', $secondPublicId)->assertJsonPath('data', null);
        $firstRequest = $created->json('team_requests.0.id');
        $secondRequest = $created->json('team_requests.1.id');
        $this->assertDatabaseEmpty('notification_dispatches');
        $this->browser('POST', self::OWN, $cookies, ['team_ids' => [$firstPublicId], 'reason' => 'Duplicate'])->assertConflict();
        $this->browser('POST', self::OWN, $cookies, ['team_ids' => [], 'reason' => 'Instance only'])->assertCreated();
        $this->browser('GET', self::OWN, $cookies)->assertOk()->assertJsonCount(2, 'team_requests')
            ->assertJsonPath('data.reason', 'Instance only')->assertJsonPath('can_request_instance', true)
            ->assertJsonPath('can_request_team', true);
        $this->browser('GET', self::ADMIN, $adminCookies)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.reason', 'Instance only');
        $teamReview = "/api/v1/teams/{$firstPublicId}/access-requests";
        $this->browser('GET', $teamReview, $adminCookies)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $firstRequest)->assertJsonPath('data.0.user.email_verified', true);
        $this->browser('GET', "/api/v1/teams/{$secondPublicId}/access-requests", $adminCookies)->assertNotFound();
        $this->browser('POST', $teamReview.'/'.$secondRequest.'/resolve', $adminCookies)->assertNotFound();
        $this->browser('POST', self::ADMIN.'/'.$firstRequest.'/resolve', $adminCookies)->assertNotFound();
        $this->browser('POST', $teamReview.'/'.$firstRequest.'/resolve', $adminCookies)->assertOk()
            ->assertJsonPath('data.status', 'resolved')->assertJsonPath('data.user.email_verified', true);
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $first, 'user_id' => $requester->id]);

        $this->browser('POST', self::OWN, $adminCookies, ['team_ids' => [$secondPublicId], 'reason' => 'Another team'])
            ->assertForbidden();
        $this->browser('POST', self::OWN, $adminCookies, ['team_ids' => [], 'reason' => 'Already has Portal'])->assertForbidden();
    }

    public function test_active_membership_or_scoped_role_blocks_new_requests_but_archived_history_does_not(): void
    {
        config(['auth.access.team_requests_allowed' => true]);
        Route::middleware('api')->prefix('api')->group(base_path('routes/api.php'));
        $this->createPortalAdmin();
        $member = $this->member();
        $roleOnly = $this->member();
        $history = $this->member();
        $firstPublicId = (string) Str::uuid7();
        $first = $firstPublicId;
        DB::table('teams')->insert(['id' => $firstPublicId, 'slug' => 'alpha', 'name' => 'Alpha']);
        $secondPublicId = (string) Str::uuid7();
        DB::table('teams')->insert(['id' => $secondPublicId, 'slug' => 'beta', 'name' => 'Beta']);
        $archivedPublicId = (string) Str::uuid7();
        $archived = $archivedPublicId;
        DB::table('teams')->insert(['id' => $archivedPublicId, 'slug' => 'archived', 'name' => 'Archive', 'archived_at' => now()]);
        $member->teams()->attach($first);
        $history->teams()->attach($archived);
        $role = Role::create(['name' => 'reviewer', 'guard_name' => 'web', 'team_id' => $first]);
        DB::table('model_has_roles')->insert([
            'team_id' => $first, 'role_id' => $role->id, 'model_id' => $roleOnly->id, 'model_type' => $roleOnly->getMorphClass(),
        ]);
        $archivedRole = Role::create(['name' => 'reviewer', 'guard_name' => 'web', 'team_id' => $archived]);
        DB::table('model_has_roles')->insert([
            'team_id' => $archived, 'role_id' => $archivedRole->id, 'model_id' => $history->id, 'model_type' => $history->getMorphClass(),
        ]);

        foreach ([[$member, 'waiting_for_role'], [$roleOnly, 'already_assigned']] as [$account, $eligibility]) {
            $cookies = $this->login($account);
            $this->browser('GET', self::OWN, $cookies)->assertOk()->assertJsonPath('request_eligibility', $eligibility)
                ->assertJsonPath('can_request_instance', false);
            $this->browser('GET', self::OWN.'/teams', $cookies)->assertOk()->assertJsonCount(0, 'data');
            $this->browser('POST', self::OWN, $cookies, ['reason' => 'Instance'])->assertForbidden();
            $this->browser('POST', self::OWN, $cookies, ['team_ids' => [$secondPublicId], 'reason' => 'Different team'])->assertForbidden();
        }
        $this->assertDatabaseEmpty('user_access_requests');

        $cookies = $this->login($history);
        $this->browser('GET', self::OWN, $cookies)->assertOk()->assertJsonPath('request_eligibility', 'eligible')
            ->assertJsonPath('can_request_instance', true);
        $this->browser('GET', self::OWN.'/teams?q=beta', $cookies)->assertOk()
            ->assertJsonPath('data', [['id' => $secondPublicId, 'name' => 'Beta', 'has_pending_request' => false]]);
        $this->browser('POST', self::OWN, $cookies, ['team_ids' => [$secondPublicId], 'reason' => 'Archived history only'])->assertCreated();
    }

    private function member(array $attributes = []): User
    {
        return User::factory()->create($attributes + ['password' => self::PASSWORD, 'is_admin' => false]);
    }

    public function test_scoped_team_decisions_require_reason_and_approve_only_membership(): void
    {
        config(['auth.access.team_requests_allowed' => true]);
        Route::middleware('api')->prefix('api')->group(base_path('routes/api.php'));
        $admin = $this->createPortalAdmin(['password' => self::PASSWORD, 'email_verified_at' => now()]);
        $approved = $this->member();
        $rejected = $this->member();
        $outside = $this->member();
        $team = $this->insertTeamFixture(['slug' => 'decisions', 'name' => 'Decisions']);
        $other = $this->insertTeamFixture(['slug' => 'outside', 'name' => 'Outside']);
        $role = Role::create(['name' => 'admin', 'guard_name' => 'web', 'team_id' => $team]);
        $role->givePermissionTo(PermissionCatalog::configured()['roles']['admin']);
        DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $admin->id]);
        DB::table('model_has_roles')->insert([
            'team_id' => $team, 'role_id' => $role->id, 'model_id' => $admin->id, 'model_type' => $admin->getMorphClass(),
        ]);
        $adminCookies = $this->login($admin);
        $teamReview = "/api/v1/teams/{$team}/access-requests";
        $requestIds = [];
        foreach ([[$approved, $team], [$rejected, $team], [$outside, $other]] as [$member, $target]) {
            $requestIds[] = $this->browser('POST', self::OWN, $this->login($member), [
                'team_ids' => [$target], 'reason' => 'Fixture access requested.',
            ])->assertCreated()->json('team_requests.0.id');
        }
        [$approveId, $rejectId, $otherId] = $requestIds;
        $this->browser('GET', $teamReview, $adminCookies)->assertOk()->assertJsonPath('meta.can_approve', true)->assertJsonCount(2, 'data');
        $rejectBody = ['decision' => 'rejected', 'password' => self::PASSWORD];
        $this->browser('POST', "{$teamReview}/{$otherId}/decision", $adminCookies, $rejectBody + ['reason' => 'Other team'])->assertNotFound();
        $this->browser('POST', "{$teamReview}/{$rejectId}/decision", $adminCookies, $rejectBody + ['reason' => '   '])
            ->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->browser('POST', "{$teamReview}/{$rejectId}/decision", $adminCookies, $rejectBody + ['reason' => '  Not needed.  '])
            ->assertOk()->assertJsonPath('data.decision', 'rejected')->assertJsonPath('data.decision_reason', 'Not needed.');
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $team, 'user_id' => $rejected->id]);
        $this->browser('POST', "{$teamReview}/{$approveId}/decision", $adminCookies, ['decision' => 'approved', 'password' => self::PASSWORD])
            ->assertOk()->assertJsonPath('data.decision', 'approved');
        $this->assertDatabaseHas('team_memberships', ['team_id' => $team, 'user_id' => $approved->id]);
        $this->assertDatabaseMissing('model_has_roles', ['team_id' => $team, 'model_id' => $approved->id]);
        $this->browser('POST', "{$teamReview}/{$approveId}/decision", $adminCookies, ['decision' => 'approved', 'password' => self::PASSWORD])->assertConflict();
        $this->browser('GET', self::OWN, $this->login($rejected))->assertOk()->assertJsonMissingPath('team_requests.0.decision_reason');
    }

    private function login(User $user): array
    {
        $guest = $this->cookies($this->browser('GET', '/api/v1/auth/csrf')->assertNoContent());

        $cookies = $this->cookies($this->browser('POST', '/api/v1/auth/login', $guest, [
            'email' => $user->email, 'password' => self::PASSWORD,
        ])->assertOk()->assertJsonPath('two_factor', false));

        return $cookies + ['test_expected_account' => $user->id];
    }

    private function cookies(TestResponse $response): array
    {
        $cookies = [];
        foreach ($response->headers->getCookies() as $cookie) {
            $cookies[$cookie->getName()] = $cookie->getValue();
        }

        return $cookies;
    }

    private function browser(string $method, string $path, array $cookies = [], array $body = [], bool $csrf = true, bool $bind = true): TestResponse
    {
        Auth::forgetGuards();
        $this->app->forgetInstance('auth.driver');
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $route->flushController();
        }
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');
        $headers = ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'];
        if ($csrf && isset($cookies['XSRF-TOKEN'])) {
            $headers['HTTP_X_XSRF_TOKEN'] = $cookies['XSRF-TOKEN'];
        }

        if ($bind && isset($cookies['test_expected_account'])) {
            $headers['HTTP_X_EXPECTED_ACCOUNT'] = $cookies['test_expected_account'];
        }
        unset($cookies['test_expected_account']);

        return $this->call($method, 'https://identity.example.test'.$path, [], $cookies, [], $headers, json_encode($body))
            ->assertHeader('Cache-Control', 'no-store, private');
    }
}
