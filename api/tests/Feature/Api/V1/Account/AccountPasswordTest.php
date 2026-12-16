<?php

namespace Tests\Feature\Api\V1\Account;

use App\Jobs\Auth\BroadcastSessionRevoked;
use App\Models\User;
use App\Platform\Auth\SessionRealtime;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Queue;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AccountPasswordTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/account/password';

    private const CURRENT = '  fictional current  ';

    private const REPLACEMENT = '  fictional replacement  ';

    public function test_hash_shaped_password_is_hashed_and_remember_token_is_cleared(): void
    {
        $admin = $this->admin();
        $replacement = Hash::make('fixture');

        $this->actingAs($admin, 'web')->putJson(self::PATH, self::payload($replacement))->assertNoContent();

        $admin->refresh();
        $this->assertNotSame($replacement, $admin->password);
        $this->assertTrue(Hash::check($replacement, $admin->password));
        $this->assertNull($admin->remember_token);
        $this->assertGuest('web');
    }

    public function test_password_change_revokes_other_live_sessions_without_signalling_the_requesting_device(): void
    {
        $this->enableSessionRealtime();
        Queue::fake();
        config(['session.driver' => 'database', 'session.connection' => null, 'session.lottery' => [0, 100]]);
        $admin = $this->admin();
        $unrelated = User::factory()->create();
        $current = str_repeat('a', 40);
        $other = str_repeat('b', 40);
        $expired = str_repeat('c', 40);
        $outside = str_repeat('d', 40);
        foreach ([$current => $admin, $other => $admin, $expired => $admin, $outside => $unrelated] as $id => $user) {
            DB::table('sessions')->insert([
                'id' => $id, 'user_id' => $user->id, 'payload' => base64_encode(serialize([])),
                'last_activity' => $id === $expired ? now()->subDays(2)->timestamp : now()->timestamp,
            ]);
        }

        $this->withCredentials()->withCookie(config('session.cookie'), $current)->actingAs($admin, 'web')
            ->putJson(self::PATH, self::payload())->assertNoContent();

        $this->assertDatabaseMissing('sessions', ['user_id' => $admin->id]);
        $this->assertDatabaseHas('sessions', ['id' => $outside, 'user_id' => $unrelated->id]);
        Queue::assertPushedOn('portal-realtime', BroadcastSessionRevoked::class,
            fn (BroadcastSessionRevoked $job): bool => $job->channel === SessionRealtime::channel($other));
        Queue::assertCount(1);
        $this->assertGuest('web');
    }

    #[DataProvider('invalidPayloads')]
    public function test_invalid_password_change_preserves_hash_and_session(array $payload, string $field): void
    {
        $admin = $this->admin();
        $hash = $admin->password;

        $this->actingAs($admin, 'web')->putJson(self::PATH, $payload)
            ->assertUnprocessable()->assertJsonValidationErrors($field)
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertDontSee(self::CURRENT)->assertDontSee(self::REPLACEMENT)
            ->assertSessionMissing('_old_input');

        $this->assertSame($hash, $admin->refresh()->password);
        $this->assertSame('fictional-remember-token', $admin->remember_token);
        $this->assertAuthenticatedAs($admin, 'web');
    }

    public function test_password_reuse_is_reported_only_after_current_password_proof(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin, 'web')->putJson(self::PATH, array_replace(self::payload(self::CURRENT), ['current_password' => 'wrong']))
            ->assertUnprocessable()->assertJsonValidationErrors('current_password')->assertJsonMissingPath('errors.password');

        app()->setLocale('id');
        $this->putJson(self::PATH, self::payload(self::CURRENT))->assertUnprocessable()
            ->assertJsonPath('errors.password.0', 'Pilih kata sandi yang berbeda dari kata sandi saat ini.');
    }

    public static function invalidPayloads(): array
    {
        return [
            'missing' => [[], 'current_password'],
            'unexpected' => [self::payload() + ['is_admin' => null], 'credentials'],
            'wrong current' => [array_replace(self::payload(), ['current_password' => trim(self::CURRENT)]), 'current_password'],
            'oversize current' => [array_replace(self::payload(), ['current_password' => str_repeat('a', 73)]), 'current_password'],
            'NUL current' => [array_replace(self::payload(), ['current_password' => "bad\0current"]), 'current_password'],
            'non-string current' => [array_replace(self::payload(), ['current_password' => 123]), 'current_password'],
            'unchanged' => [self::payload(self::CURRENT), 'password'],
            'short multibyte' => [self::payload(str_repeat('é', 7)), 'password'],
            'oversize multibyte' => [self::payload(str_repeat('é', 37)), 'password'],
            'NUL replacement' => [self::payload(self::REPLACEMENT."\0"), 'password'],
            'non-string confirmation' => [array_replace(self::payload(), ['password_confirmation' => 123]), 'password_confirmation'],
            'nested credentials' => [['credentials' => self::payload()], 'credentials'],
            'confirmation' => [array_replace(self::payload(), ['password_confirmation' => trim(self::REPLACEMENT)]), 'password'],
        ];
    }

    public function test_minimum_applies_to_the_replacement_but_not_current_password(): void
    {
        $current = 'old-secret';
        $admin = $this->admin(['password' => $current]);
        $payload = ['current_password' => $current];

        $this->actingAs($admin, 'web')->putJson(self::PATH, $payload + self::payload(str_repeat('r', 7)))
            ->assertUnprocessable()->assertJsonValidationErrors(['password', 'password_confirmation']);
        $this->actingAs($admin, 'web')->putJson(self::PATH, $payload + self::payload(str_repeat('r', 8)))
            ->assertNoContent();
    }

    public function test_bcrypt_accepts_exactly_72_utf8_bytes(): void
    {
        $admin = $this->admin();
        $password = str_repeat('é', 36);

        $this->actingAs($admin, 'web')->putJson(self::PATH, self::payload($password))
            ->assertNoContent();

        $this->assertTrue(Hash::check($password, $admin->fresh()->password));
    }

    public function test_only_json_body_supplies_credentials(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin, 'web')->put(self::PATH, self::payload())->assertUnprocessable();
        $this->putJson(self::PATH.'?'.http_build_query(self::payload()), [])->assertUnprocessable();
        $this->call('PUT', self::PATH, [], [], [], ['CONTENT_TYPE' => 'application/json'], '{')
            ->assertUnprocessable();
        $this->assertSame($admin->password, $admin->fresh()->password);
    }

    public function test_web_portal_access_and_persisted_access_are_required(): void
    {
        $this->putJson(self::PATH, self::payload())->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'web')->putJson(self::PATH, self::payload())->assertForbidden();
        $this->flushSession();
        $this->actingAs(User::factory()->create(['is_admin' => true, 'is_disabled' => true]), 'web')
            ->putJson(self::PATH, self::payload())->assertForbidden();

        $this->flushSession();
        $admin = $this->admin();
        DB::table('platform_role_assignments')->where('user_id', $admin->id)->delete();
        $this->actingAs($admin, 'web')->putJson(self::PATH, self::payload())->assertForbidden();
        $this->assertSame($admin->password, $admin->fresh()->password);
    }

    public function test_stale_guard_password_cannot_overwrite_the_persisted_password(): void
    {
        $admin = $this->admin();
        $hash = Hash::make('fictional concurrent password');
        User::query()->whereKey($admin->id)->update(['password' => $hash]);

        $this->actingAs($admin, 'web')->putJson(self::PATH, self::payload())
            ->assertUnprocessable()->assertJsonValidationErrors('current_password');
        $this->assertSame($hash, $admin->fresh()->password);
    }

    public function test_failed_attempts_are_limited_per_admin(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin, 'web');

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->putJson(self::PATH, array_replace(self::payload(), ['current_password' => 'wrong']))
                ->assertUnprocessable();
        }

        $this->putJson(self::PATH, self::payload())->assertTooManyRequests()
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->assertSame($admin->password, $admin->fresh()->password);

        $this->flushSession();
        $this->actingAs($this->admin(), 'web')->putJson(self::PATH, self::payload(str_repeat('é', 36)))
            ->assertNoContent();
    }

    private function admin(array $attributes = []): User
    {
        return $this->createPortalAdmin($attributes + [
            'password' => self::CURRENT, 'remember_token' => 'fictional-remember-token',
        ]);
    }

    private static function payload(string $replacement = self::REPLACEMENT): array
    {
        return [
            'current_password' => self::CURRENT,
            'password' => $replacement,
            'password_confirmation' => $replacement,
        ];
    }
}
