<?php

namespace App\Actions\Users;

use App\Models\User;
use App\Platform\Auth\SensitiveActionProof;
use App\Rules\BcryptPassword;
use DomainException;
use Illuminate\Session\DatabaseSessionHandler;
use Illuminate\Support\Facades\Session;
use Illuminate\Support\Facades\Validator;
use SensitiveParameter;

final class ResetUserTwoFactor
{
    public function __invoke(
        string $actorEmail,
        string $targetEmail,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] string $code,
    ): void {
        if (! app()->runningInConsole() || ! app()->isDownForMaintenance()) {
            throw new DomainException('Authenticator reset requires a drained portal in maintenance mode.');
        }
        $connection = (new User)->getConnection();
        if (config('session.driver') !== 'database'
            || (config('session.connection') ?? config('database.default')) !== $connection->getName()
            || ! Session::getHandler() instanceof DatabaseSessionHandler) {
            throw new DomainException('Authenticator reset requires database sessions on the application connection.');
        }

        $connection->transaction(function () use ($connection, $actorEmail, $targetEmail, $password, $code): void {
            $accounts = User::query()->whereIn('email', [$actorEmail, $targetEmail])
                ->orderBy('id')->lockForUpdate()->get()->keyBy('email');
            $actor = $accounts->get($actorEmail);
            $target = $accounts->get($targetEmail);
            if ($actor === null || $actor->requires_setup !== false || ! $actor->can('access-admin')
                || ! is_string($actor->two_factor_secret) || $actor->two_factor_secret === ''
                || $actor->two_factor_confirmed_at === null
                || Validator::make(['password' => $password], [
                    'password' => ['bail', 'required', 'string', new BcryptPassword],
                ])->fails() || preg_match('/\A[0-9]{6}\z/D', $code) !== 1) {
                throw new DomainException('A full Admin with an enrolled authenticator must provide current credentials.');
            }
            if ($target === null || $target->is($actor) || $target->is_disabled
                || $target->requires_setup !== false || ! $target->getAuthPassword()) {
                throw new DomainException('Choose a different enabled account which has completed setup.');
            }

            $proof = app(SensitiveActionProof::class);
            if (! $proof->requiresAuthenticator($target)) {
                throw new DomainException('The target does not have an authenticator to reset.');
            }
            $proof->verify($actor, $password, $code);

            $target->two_factor_secret = null;
            $target->two_factor_confirmed_at = null;
            $target->two_factor_recovery_codes = null;
            $target->setRememberToken(null);
            if (! $target->save()) {
                throw new DomainException('The authenticator reset could not be saved.');
            }
            $connection->table(config('session.table'))->where('user_id', $target->getKey())->delete();
            $connection->table('passkeys')->where('user_id', $target->getKey())->delete();
            $connection->table('password_reset_tokens')->where('email', $target->email)->delete();
            if (! $connection->table('console_user_two_factor_reset_audits')->insert([
                'actor_id' => $actor->getKey(),
                'target_id' => $target->getKey(),
                'created_at' => now('UTC'),
            ])) {
                throw new DomainException('The authenticator reset audit could not be saved.');
            }
        });
    }
}
