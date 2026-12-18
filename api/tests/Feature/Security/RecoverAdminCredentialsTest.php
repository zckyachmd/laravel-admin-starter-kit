<?php

namespace Tests\Feature\Security;

use App\Actions\Account\ChangePassword;
use App\Actions\Account\RecoverAdminCredentials;
use App\Jobs\Auth\BroadcastSessionRevoked;
use App\Models\User;
use App\Platform\Auth\SessionRealtime;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Passwords\PasswordBroker;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class RecoverAdminCredentialsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->artisan('migrate:fresh')->assertSuccessful();
        config(['session.driver' => 'database']);
    }

    protected function tearDown(): void
    {
        // Credential recovery must run outside a test transaction; never roll back forward-only cleanups.
        $this->artisan('migrate:fresh')->assertSuccessful();
        parent::tearDown();
    }

    public function test_issued_token_resets_only_the_named_admin_and_is_consumed(): void
    {
        $this->enableSessionRealtime();
        Queue::fake();
        $admin = $this->createPortalAdmin(['email' => 'admin@example.test']);
        $other = $this->createPortalAdmin(['email' => 'other@example.test']);
        $first = str_repeat('a', 40);
        $second = str_repeat('b', 40);
        $this->persistSession($first, $admin);
        $this->persistSession($second, $admin);
        $this->persistSession('other', $other);
        $this->persistSession('guest');

        $recovery = new RecoverAdminCredentials;
        $issued = $recovery->issue(' ADMIN@Example.Test ');
        $this->assertSame($admin->email, $issued['email']);
        $token = $issued['token'];
        $this->assertTrue(Password::broker('users')->tokenExists($admin, $token));
        $this->assertNotEmpty($admin->getRememberToken());

        $this->assertSame(PasswordBroker::PASSWORD_RESET, $recovery->reset(
            ' ADMIN@Example.Test ', $token, 'New synthetic password',
        ));

        $admin->refresh();
        $this->assertTrue(Hash::check('New synthetic password', $admin->getAuthPassword()));
        $this->assertFalse(Hash::check('password', $admin->getAuthPassword()));
        $this->assertDatabaseHas('users', ['id' => $admin->getKey(), 'remember_token' => null]);
        $this->assertDatabaseMissing('sessions', ['user_id' => $admin->getKey()]);
        $this->assertDatabaseHas('sessions', ['id' => 'other', 'user_id' => $other->getKey()]);
        $this->assertDatabaseHas('sessions', ['id' => 'guest', 'user_id' => null]);
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $admin->email]);
        Queue::assertCount(2);
        $this->assertEqualsCanonicalizing([SessionRealtime::channel($first), SessionRealtime::channel($second)],
            Queue::pushed(BroadcastSessionRevoked::class)->pluck('channel')->all());

        $this->assertSame(PasswordBroker::INVALID_TOKEN, $recovery->reset(
            $admin->email, $token, 'Another synthetic password',
        ));
        $this->assertSame($admin->getAuthPassword(), $admin->fresh()->getAuthPassword());
    }

    public function test_mysql_case_insensitive_lookup_preserves_the_persisted_recovery_address(): void
    {
        if (DB::connection()->getDriverName() !== 'mysql') {
            $this->markTestSkipped('Requires the disposable MySQL collation.');
        }

        $admin = $this->createPortalAdmin(['email' => 'OriginalCase@example.test']);
        $issued = (new RecoverAdminCredentials)->issue('originalcase@example.test');

        $this->assertNotNull($issued);
        $this->assertSame($admin->email, $issued['email']);
        $this->assertTrue(Password::broker('users')->tokenExists($admin, $issued['token']));
    }

    public function test_active_admin_can_reset_using_local_mail_log_and_sign_in(): void
    {
        $this->app->instance('env', 'local');

        // Reset cached request state while retaining the disposable database.
        $request = function (string $method, string $path, array $cookies = [], array $body = []): TestResponse {
            Auth::forgetGuards();
            $this->app->forgetInstance('auth.driver');
            foreach (Route::getRoutes()->getRoutes() as $route) {
                $route->flushController();
            }
            $this->app['session']->forgetDrivers();
            $this->app->forgetInstance('session.store');

            return $this->call($method, '/api/v1/auth'.$path, [], $cookies, [], [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_X_XSRF_TOKEN' => $cookies['XSRF-TOKEN'] ?? '',
            ], json_encode($body));
        };
        $cookiesFrom = fn (TestResponse $response): array => [
            config('session.cookie') => $response->getCookie(config('session.cookie'), false)->getValue(),
            'XSRF-TOKEN' => $response->getCookie('XSRF-TOKEN', false)->getValue(),
        ];
        $oldPassword = 'Former synthetic password';
        $admin = $this->createPortalAdmin([
            'email' => 'recovered-admin@example.test',
            'password' => $oldPassword,
        ]);
        $newPassword = 'New synthetic password';
        $signIn = function (string $password) use ($admin, $request, $cookiesFrom): array {
            $guest = $cookiesFrom($request('GET', '/csrf')->assertNoContent());
            $login = $request('POST', '/login', $guest, [
                'email' => $admin->email,
                'password' => $password,
            ])->assertOk()->assertExactJson(['two_factor' => false]);

            return $cookiesFrom($login);
        };

        $signedIn = $signIn($oldPassword);
        $identity = ['data' => ['id' => $admin->public_id, ...$admin->only(['name', 'email']), 'active_team_name' => 'Default team']];
        $session = $request('GET', '/session', $signedIn)->assertOk()->assertJson($identity)->assertJsonPath('data.navigation.users', true);

        $recovery = new RecoverAdminCredentials;
        $issued = $recovery->issue($admin->email);
        $this->assertNotNull($issued);
        $token = $issued['token'];
        $url = $this->readLoggedResetUrl($admin, $token);

        $this->assertSame('127.0.0.1', parse_url($url, PHP_URL_HOST));
        $this->assertSame('/reset-password', parse_url($url, PHP_URL_PATH));
        parse_str((string) parse_url($url, PHP_URL_QUERY), $reset);
        $this->assertTrue(isset($reset['email'], $reset['token']), 'Expected an email and token in the log URL.');
        $this->assertSame(PasswordBroker::PASSWORD_RESET, $recovery->reset($reset['email'], $reset['token'], $newPassword));
        $this->assertSame(PasswordBroker::INVALID_TOKEN, $recovery->reset($reset['email'], $reset['token'], $newPassword));

        $request('GET', '/session', $cookiesFrom($session))->assertUnauthorized();
        $request('GET', '/session', $signIn($newPassword))->assertOk()->assertJson($identity)->assertJsonPath('data.navigation.users', true);
    }

    public function test_signed_in_password_change_cleans_up_its_pending_recovery_record(): void
    {
        $admin = $this->createPortalAdmin([
            'email' => 'change-password@example.test',
            'password' => 'Former synthetic password',
        ]);
        $other = $this->createPortalAdmin();
        $recovery = new RecoverAdminCredentials;
        $this->assertNotNull($recovery->issue($admin->email));
        $this->assertNotNull($recovery->issue($other->email));

        (new ChangePassword)($admin->getKey(), 'Former synthetic password', 'New synthetic password');

        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $admin->email]);
        $this->assertDatabaseHas('password_reset_tokens', ['email' => $other->email]);
        $this->assertTrue(Hash::check('New synthetic password', $admin->fresh()->getAuthPassword()));
    }

    public function test_failed_token_consumption_rolls_back_password_and_session_changes(): void
    {
        $this->enableSessionRealtime();
        Queue::fake();
        $admin = $this->createPortalAdmin(['email' => 'admin@example.test']);
        $id = str_repeat('a', 40);
        $this->persistSession($id, $admin);
        $recovery = new RecoverAdminCredentials;
        $issued = $recovery->issue($admin->email);
        $this->assertNotNull($issued);
        $token = $issued['token'];

        $interrupt = true;
        DB::listen(static function (QueryExecuted $query) use (&$interrupt): void {
            if ($interrupt && str_starts_with(strtolower($query->sql), 'delete from')
                && str_contains($query->sql, 'password_reset_tokens')) {
                $interrupt = false;
                throw new RuntimeException('Synthetic persistence interruption.');
            }
        });

        try {
            $recovery->reset($admin->email, $token, 'New synthetic password');
            $this->fail('Expected the recovery transaction to be interrupted.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Synthetic persistence interruption.', $exception->getMessage());
        }

        $current = $admin->fresh();
        $this->assertSame($admin->getAuthPassword(), $current->getAuthPassword());
        $this->assertSame($admin->getRememberToken(), $current->getRememberToken());
        $this->assertDatabaseHas('sessions', ['id' => $id, 'user_id' => $admin->getKey()]);
        Queue::assertNothingPushed();
        $this->assertTrue(Password::broker('users')->tokenExists($admin, $token));
        $this->assertSame(PasswordBroker::PASSWORD_RESET, $recovery->reset($admin->email, $token, 'New synthetic password'));
        $this->assertTrue(Hash::check('New synthetic password', $admin->fresh()->getAuthPassword()));
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $admin->email]);
        Queue::assertPushedOn('portal-realtime', BroadcastSessionRevoked::class,
            fn (BroadcastSessionRevoked $job): bool => $job->channel === SessionRealtime::channel($id));
        Queue::assertCount(1);
    }

    public function test_only_enabled_admins_are_eligible(): void
    {
        User::factory()->create(['email' => 'disabled@example.test', 'is_admin' => true, 'is_disabled' => true]);
        User::factory()->create(['email' => 'member@example.test', 'is_admin' => false]);
        $recovery = new RecoverAdminCredentials;

        foreach (['disabled@example.test', 'member@example.test', 'unknown@example.test'] as $email) {
            $this->assertNull($recovery->issue($email));
            $this->assertSame(PasswordBroker::INVALID_USER, $recovery->reset($email, 'unused', 'New synthetic password'));
        }

        $this->assertDatabaseCount('password_reset_tokens', 0);
    }

    public function test_production_denies_recovery(): void
    {
        $environment = $this->app->environment();
        $this->app->instance('env', 'production');

        $this->expectException(LogicException::class);
        $this->expectExceptionMessage('Credential recovery is unavailable.');

        try {
            (new RecoverAdminCredentials)->issue('admin@example.test');
        } finally {
            $this->app->instance('env', $environment);
        }
    }

    public function test_server_database_recovery_requires_its_own_transaction(): void
    {
        if (! in_array(DB::connection()->getDriverName(), ['mysql', 'pgsql'], true)) {
            $this->markTestSkipped('This transaction precondition applies to server databases.');
        }

        $this->expectException(LogicException::class);
        $this->expectExceptionMessage('Unsupported credential recovery configuration.');

        DB::transaction(fn () => (new RecoverAdminCredentials)->issue('admin@example.test'));
    }

    #[DataProvider('unsupportedConfiguration')]
    public function test_unsupported_configuration_denies_recovery(string $key, string $value): void
    {
        config([$key => $value]);

        $this->expectException(LogicException::class);
        $this->expectExceptionMessage('Unsupported credential recovery configuration.');

        (new RecoverAdminCredentials)->reset('admin@example.test', 'unused', 'New synthetic password');
    }

    public static function unsupportedConfiguration(): array
    {
        return [
            'session driver' => ['session.driver', 'array'],
            'session table' => ['session.table', 'custom_sessions'],
            'session connection' => ['session.connection', 'other'],
            'broker name' => ['auth.defaults.passwords', 'other'],
            'broker driver' => ['auth.passwords.users.driver', 'cache'],
            'broker table' => ['auth.passwords.users.table', 'custom_tokens'],
            'broker provider' => ['auth.passwords.users.provider', 'other'],
            'broker connection' => ['auth.passwords.users.connection', 'other'],
        ];
    }

    private function readLoggedResetUrl(User $admin, #[\SensitiveParameter] string $token): string
    {
        $file = tempnam(sys_get_temp_dir(), 'starter-kit-recovery-');

        if ($file === false) {
            throw new RuntimeException('Unable to create an isolated mail log.');
        }

        $previous = ResetPassword::$createUrlCallback;
        config([
            'mail.default' => 'recovery-test',
            'mail.mailers.recovery-test' => ['transport' => 'log', 'channel' => 'recovery-test'],
            'logging.channels.recovery-test' => ['driver' => 'single', 'path' => $file, 'permission' => 0600],
        ]);
        ResetPassword::createUrlUsing(static fn (User $recipient, string $resetToken): string => 'http://127.0.0.1/reset-password?'.http_build_query([
            'email' => $recipient->email,
            'token' => $resetToken,
        ]));

        try {
            $admin->sendPasswordResetNotification($token);
            $message = (string) file_get_contents($file);

            if (! preg_match('~href="(http://127\\.0\\.0\\.1/reset-password\\?[^"]+)"~', $message, $match)) {
                throw new RuntimeException('No local recovery URL found in the mail log.');
            }

            return html_entity_decode($match[1], ENT_QUOTES | ENT_HTML5);
        } finally {
            ResetPassword::$createUrlCallback = $previous;
            unlink($file);
        }
    }

    private function persistSession(string $id, ?User $user = null): void
    {
        DB::table('sessions')->insert([
            'id' => $id,
            'user_id' => $user?->getKey(),
            'payload' => '',
            'last_activity' => time(),
        ]);
    }
}
