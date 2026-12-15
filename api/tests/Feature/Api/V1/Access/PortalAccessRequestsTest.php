<?php

namespace Tests\Feature\Api\V1\Access;

use App\Models\PortalAccessRequest;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Laravel\Fortify\Actions\EnableTwoFactorAuthentication;
use Laravel\Fortify\Fortify;
use PragmaRX\Google2FA\Google2FA;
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
        $member = $this->member();
        $other = $this->member();
        $adminCookies = $this->login($admin);
        $memberCookies = $this->login($member);
        $otherCookies = $this->login($other);

        $this->browser('GET', self::OWN, $adminCookies)->assertForbidden();
        $this->browser('GET', '/api/v1/auth/session', $memberCookies)->assertForbidden();
        $this->browser('GET', '/api/v1/users', $memberCookies)->assertForbidden();
        $this->browser('GET', self::OWN, $memberCookies)->assertExactJson(['data' => null]);
        $this->browser('POST', self::OWN, $memberCookies, ['reason' => 'missing token'], false)->assertStatus(419);
        $this->browser('POST', self::OWN, $memberCookies, ['reason' => str_repeat('x', 501)])->assertUnprocessable();
        $created = $this->browser('POST', self::OWN, $memberCookies, ['reason' => '  Tugas operasional Portal.  ', 'user_id' => $other->id])
            ->assertCreated()->assertJsonPath('data.reason', 'Tugas operasional Portal.')
            ->assertJsonPath('data.status', 'pending')->assertJsonMissingPath('data.user');
        $id = $created->json('data.id');
        $this->browser('GET', self::OWN.'?user_id='.$other->id, $memberCookies)->assertJsonPath('data.id', $id);
        $this->browser('GET', self::OWN.'?user_id='.$member->id, $otherCookies)->assertExactJson(['data' => null]);
        $this->browser('POST', self::OWN, $memberCookies, ['reason' => 'another reason'])->assertConflict();

        $resolve = self::ADMIN.'/'.$id.'/resolve';
        $this->browser('GET', self::ADMIN, $memberCookies)->assertForbidden();
        $this->browser('POST', $resolve, $otherCookies)->assertForbidden();
        $this->browser('GET', self::ADMIN, $adminCookies)->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.user.id', $member->id)
            ->assertJsonPath('meta.total', 1);
        $this->browser('GET', self::ADMIN.'?status=all', $adminCookies)->assertUnprocessable();
        $this->browser('POST', $resolve, $adminCookies, [], false)->assertStatus(419);
        $this->browser('POST', $resolve, $adminCookies)->assertOk()->assertJsonPath('data.status', 'resolved');
        $this->browser('POST', $resolve, $adminCookies)->assertConflict();
        $this->browser('GET', self::ADMIN, $adminCookies)->assertJsonCount(0, 'data');
        $this->browser('GET', self::ADMIN.'?status=resolved', $adminCookies)->assertJsonPath('data.0.id', $id);
        $this->browser('GET', self::OWN, $memberCookies)->assertJsonPath('data.status', 'resolved');
        $this->browser('GET', '/api/v1/auth/session', $memberCookies)->assertForbidden();
        $this->assertFalse($member->refresh()->is_admin);
        $this->assertFalse($member->can('access-admin'));

        $second = $this->browser('POST', self::OWN, $memberCookies, ['reason' => 'Permintaan baru.'])
            ->assertCreated()->assertJsonPath('data.status', 'pending')->json('data.id');
        $this->assertNotSame($id, $second);
        $this->browser('GET', self::OWN, $memberCookies)->assertJsonPath('data.id', $second);
        $this->assertDatabaseHas('portal_access_request_audits', ['request_id' => $id, 'actor_id' => $member->id, 'event' => 'submitted']);
        $this->assertDatabaseHas('portal_access_request_audits', ['request_id' => $id, 'actor_id' => $admin->id, 'event' => 'resolved']);
        $this->assertDatabaseCount('portal_access_request_audits', 3);

        $adminId = $admin->id;
        $admin->delete();
        $this->assertDatabaseMissing('users', ['id' => $adminId]);
        $this->assertDatabaseHas('portal_access_request_audits', ['request_id' => $id, 'actor_id' => null, 'event' => 'resolved']);
        $member->delete();
        $this->assertDatabaseEmpty('portal_access_requests');
        $this->assertDatabaseEmpty('portal_access_request_audits');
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
        DB::table('first_admin_claims')->where('id', 1)->update(['permission_catalog_ready_at' => null]);
        $this->browser('GET', self::OWN, $cookies)->assertServiceUnavailable();
        $this->browser('POST', self::OWN, $cookies, ['reason' => 'Not ready'])->assertServiceUnavailable();
        $member->forceFill(['is_disabled' => true])->save();
        $this->browser('GET', self::OWN, $cookies)->assertForbidden();
        $this->browser('POST', self::OWN, $cookies, ['reason' => 'Disabled'])->assertForbidden();
        $pendingSetup = $this->member(['requires_setup' => true]);
        $guest = $this->cookies($this->browser('GET', '/api/v1/auth/csrf')->assertNoContent());
        $this->browser('POST', '/api/v1/auth/login', $guest, ['email' => $pendingSetup->email, 'password' => self::PASSWORD])
            ->assertUnprocessable();
        $this->assertDatabaseEmpty('portal_access_requests');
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

        Role::query()->where('name', 'admin')->sole()->revokePermissionTo(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $this->browser('GET', '/api/v1/auth/session', $adminCookies)->assertOk();
        $this->browser('GET', self::ADMIN, $adminCookies)->assertForbidden();
        $this->browser('POST', self::ADMIN.'/'.$id.'/resolve', $adminCookies)->assertForbidden();
    }

    public function test_unique_pending_slot_enforced_by_database(): void
    {
        $member = $this->member();
        $fields = ['user_id' => $member->id, 'pending_user_id' => $member->id, 'reason' => 'Test', 'requested_at' => now()];
        PortalAccessRequest::query()->insert($fields);
        $this->expectException(UniqueConstraintViolationException::class);
        PortalAccessRequest::query()->insert($fields);
    }

    private function member(array $attributes = []): User
    {
        return User::factory()->create($attributes + ['password' => self::PASSWORD, 'is_admin' => false]);
    }

    private function login(User $user): array
    {
        $guest = $this->cookies($this->browser('GET', '/api/v1/auth/csrf')->assertNoContent());

        return $this->cookies($this->browser('POST', '/api/v1/auth/login', $guest, [
            'email' => $user->email, 'password' => self::PASSWORD,
        ])->assertOk()->assertJsonPath('two_factor', false));
    }

    private function cookies(TestResponse $response): array
    {
        $cookies = [];
        foreach ($response->headers->getCookies() as $cookie) {
            $cookies[$cookie->getName()] = $cookie->getValue();
        }

        return $cookies;
    }

    private function browser(string $method, string $path, array $cookies = [], array $body = [], bool $csrf = true): TestResponse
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

        return $this->call($method, 'https://identity.example.test'.$path, [], $cookies, [], $headers, json_encode($body))
            ->assertHeader('Cache-Control', 'no-store, private');
    }
}
