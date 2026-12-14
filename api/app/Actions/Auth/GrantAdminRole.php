<?php

namespace App\Actions\Auth;

use App\Models\User;
use App\Rules\BcryptPassword;
use DomainException;
use Illuminate\Session\DatabaseSessionHandler;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Session;
use Illuminate\Support\Facades\Validator;

final class GrantAdminRole
{
    public function __invoke(string $actorEmail, string $targetEmail, #[\SensitiveParameter] string $password): void
    {
        if (! app()->runningInConsole() || ! app()->isDownForMaintenance()) {
            throw new DomainException('Admin grants require a drained portal in maintenance mode.');
        }

        if (Validator::make(['password' => $password], [
            'password' => ['bail', 'required', 'string', new BcryptPassword],
        ])->fails()) {
            throw new DomainException('The existing Admin credentials could not be verified.');
        }

        $connection = (new User)->getConnection();
        if (config('session.driver') !== 'database'
            || (config('session.connection') ?? config('database.default')) !== $connection->getName()
            || ! Session::getHandler() instanceof DatabaseSessionHandler) {
            throw new DomainException('Admin grants require database sessions on the application connection.');
        }

        $connection->transaction(function () use ($connection, $actorEmail, $targetEmail, $password): void {
            $accounts = User::query()->whereIn('email', [$actorEmail, $targetEmail])
                ->orderBy('id')->lockForUpdate()->get()->keyBy('email');
            $actor = $accounts->get($actorEmail);
            if ($actor === null || ! $actor->can('access-admin') || $actor->requires_setup !== false
                || ! Hash::check($password, $actor->getAuthPassword())) {
                throw new DomainException('The existing Admin credentials could not be verified.');
            }
            if ($actor->two_factor_secret !== null || $actor->two_factor_confirmed_at !== null) {
                // No console second-factor proof is configured. Never waive it based on environment.
                throw new DomainException('An Admin with authenticator data cannot authorize a grant through this command. Keep MFA enabled.');
            }

            $target = $accounts->get($targetEmail);
            if ($target === null || $target->is($actor) || $target->is_admin || $target->is_disabled
                || $target->requires_setup !== false || ! $target->getAuthPassword()) {
                throw new DomainException('The target must be a different, enabled Member who completed account setup.');
            }

            $target->is_admin = true;
            $target->setRememberToken(null);
            if (! $target->save()) {
                throw new DomainException('The Admin grant could not be saved.');
            }

            $connection->table(config('session.table'))->where('user_id', $target->getKey())->delete();
            $inserted = $connection->table('user_role_audits')->insert([
                'actor_id' => $actor->getKey(),
                'target_id' => $target->getKey(),
                'old_is_admin' => false,
                'new_is_admin' => true,
                'created_at' => now('UTC'),
            ]);
            if (! $inserted) {
                throw new DomainException('The Admin grant audit could not be saved.');
            }
        }, attempts: 3);
    }
}
