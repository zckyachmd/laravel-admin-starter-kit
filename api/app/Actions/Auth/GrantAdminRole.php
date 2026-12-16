<?php

namespace App\Actions\Auth;

use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use App\Rules\BcryptPasswordInput;
use DomainException;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Session\DatabaseSessionHandler;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Session;
use Illuminate\Support\Facades\Validator;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;
use Laravel\Fortify\Fortify;

final class GrantAdminRole
{
    public function needsAuthenticatorCode(string $actorEmail, #[\SensitiveParameter] string $password): bool
    {
        $this->requireDrainedConsole();
        $actor = $this->verifyActor(User::query()->where('email', $actorEmail)->first(), $password);
        $needsCode = $this->hasConfirmedAuthenticator($actor);

        if ($needsCode) {
            $this->requireSharedAuthenticatorCache($actor);
        }

        return $needsCode;
    }

    public function __invoke(
        string $actorEmail,
        string $targetEmail,
        #[\SensitiveParameter] string $password,
        #[\SensitiveParameter] ?string $code = null,
        string $role = PlatformRoles::SUPER_ADMIN,
    ): void {
        $this->requireDrainedConsole();
        PlatformRoles::grants($role);

        $connection = (new User)->getConnection();
        if (config('session.driver') !== 'database'
            || (config('session.connection') ?? config('database.default')) !== $connection->getName()
            || ! Session::getHandler() instanceof DatabaseSessionHandler) {
            throw new DomainException('Admin grants require database sessions on the application connection.');
        }

        $connection->transaction(function () use ($connection, $actorEmail, $targetEmail, $password, $code, $role): void {
            $accounts = User::query()->whereIn('email', [$actorEmail, $targetEmail])
                ->orderBy('id')->lockForUpdate()->get()->keyBy('email');
            $actor = $this->verifyActor($accounts->get($actorEmail), $password);

            $target = $accounts->get($targetEmail);
            if ($target === null || $target->is($actor) || $target->is_disabled
                || $target->requires_setup !== false || ! $target->getAuthPassword()) {
                throw new DomainException('The target must be a different, enabled Member who completed account setup.');
            }

            app(PortalPermissions::class)->verifyGrantTarget($target);
            $this->verifyAuthenticator($actor, $code);

            // The operator selects by email; an address typed at signup is not identity proof.
            if (! $target->hasVerifiedEmail()) {
                throw new DomainException('The target must verify its current email address before an email-based Admin grant.');
            }

            $target->is_admin = true;
            $target->setRememberToken(null);
            if (! $target->save()) {
                throw new DomainException('The Admin grant could not be saved.');
            }

            app(PortalPermissions::class)->grant($target, $role);

            $connection->table(config('session.table'))->where('user_id', $target->getKey())->delete();
            app(AuditLogWriter::class)->record($connection, $actor->id, $target->id, 'admin_role_granted', 'Admin role granted',
                ['old' => ['is_admin' => false], 'attributes' => ['is_admin' => true]], ['platform_role' => $role]);
        }, attempts: 3);
    }

    private function requireDrainedConsole(): void
    {
        if (! app()->runningInConsole() || ! app()->isDownForMaintenance()) {
            throw new DomainException('Admin grants require a drained portal in maintenance mode.');
        }
    }

    private function verifyActor(?User $actor, #[\SensitiveParameter] string $password): User
    {
        if ($actor === null || ! app(PortalPermissions::class)->isSuperAdmin($actor) || $actor->requires_setup !== false
            || Validator::make(['password' => $password], [
                'password' => BcryptPasswordInput::rules(),
            ])->fails()
            || ! Hash::check($password, $actor->getAuthPassword())) {
            throw new DomainException('The existing Admin credentials could not be verified.');
        }

        return $actor;
    }

    private function hasConfirmedAuthenticator(User $actor): bool
    {
        if ($actor->two_factor_secret === null && $actor->two_factor_confirmed_at === null
            && $actor->two_factor_recovery_codes === null) {
            return false;
        }
        if (! is_string($actor->two_factor_secret) || $actor->two_factor_secret === ''
            || $actor->two_factor_confirmed_at === null) {
            throw new DomainException('The acting Admin has incomplete authenticator enrollment. Keep MFA enabled.');
        }

        return true;
    }

    private function requireSharedAuthenticatorCache(User $actor): void
    {
        if (config('cache.default') !== 'database'
            || config('cache.stores.database.driver') !== 'database'
            || (config('cache.stores.database.connection') ?? config('database.default')) !== $actor->getConnection()->getName()) {
            throw new DomainException('Console authenticator proof requires a shared database cache on the application connection.');
        }
    }

    private function verifyAuthenticator(User $actor, #[\SensitiveParameter] ?string $code): void
    {
        if (! $this->hasConfirmedAuthenticator($actor)) {
            if ($code !== null) {
                throw new DomainException('The acting Admin authenticator changed. Start the grant again.');
            }

            return;
        }

        $this->requireSharedAuthenticatorCache($actor);
        if ($code === null || preg_match('/\A[0-9]{6}\z/', $code) !== 1) {
            throw new DomainException('Enter the acting Admin’s six-digit authenticator code.');
        }

        try {
            $secret = Fortify::currentEncrypter()->decrypt($actor->two_factor_secret);
        } catch (DecryptException) {
            throw new DomainException('The acting Admin authenticator could not be verified.');
        }

        if (! is_string($secret) || ! app(TwoFactorAuthenticationProvider::class)->verify($secret, $code)) {
            throw new DomainException('The acting Admin authenticator code could not be verified.');
        }

        // Do not rely solely on the provider's best-effort replay cache for a role grant.
        $digest = hash_hmac('sha256', $actor->getKey().':'.$code, config('app.key'));
        if (! Cache::store('database')->add('operator-admin-grant:'.$digest, true, 120)) {
            throw new DomainException('Use a fresh authenticator code to authorize the grant.');
        }
    }
}
