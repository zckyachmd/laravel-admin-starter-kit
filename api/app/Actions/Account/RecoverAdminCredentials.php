<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Auth\RecoveryAvailability;
use App\Platform\Auth\SessionInvalidation;
use Closure;
use Illuminate\Auth\Passwords\DatabaseTokenRepository;
use Illuminate\Auth\Passwords\PasswordBroker;
use Illuminate\Auth\Passwords\PasswordBrokerManager;
use Illuminate\Database\Connection;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use LogicException;
use RuntimeException;
use SensitiveParameter;

class RecoverAdminCredentials
{
    /** @return array{email: string, token: string}|null */
    public function issue(#[SensitiveParameter] string $email): ?array
    {
        return $this->forAccount($email, static function (PasswordBroker $broker, User $user): ?array {
            if ($broker->getRepository()->recentlyCreatedToken($user)) {
                return null;
            }

            return ['email' => $user->getEmailForPasswordReset(), 'token' => $broker->createToken($user)];
        });
    }

    public function reset(
        #[SensitiveParameter] string $email,
        #[SensitiveParameter] string $token,
        #[SensitiveParameter] string $password,
    ): string {
        return $this->forAccount($email, function (
            PasswordBroker $broker,
            User $user,
            Connection $connection,
        ) use ($token, $password): string {
            return $broker->reset([
                'id' => $user->getKey(),
                'email' => $user->email,
                'token' => $token,
                'password' => $password,
            ], function (User $account, #[SensitiveParameter] string $password) use ($connection): void {
                // Laravel has already validated the token and deletes it only after this callback succeeds.
                if (Hash::check($password, $account->getAuthPassword())) {
                    throw ValidationException::withMessages(['password_reused' => __('auth.password_reused')]);
                }

                $account->password = Hash::make($password);
                $account->setRememberToken(null);

                if (! $account->save()) {
                    throw new RuntimeException('Credential recovery failed.');
                }

                SessionInvalidation::delete($connection->table('sessions')->where('user_id', $account->getKey()));
            });
        }) ?? PasswordBroker::INVALID_USER;
    }

    /**
     * @template TResult
     *
     * @param  Closure(PasswordBroker, User, Connection): (TResult|null)  $operation
     * @return TResult|null
     */
    private function forAccount(#[SensitiveParameter] string $email, Closure $operation): mixed
    {
        if (! app()->environment('local', 'testing') && ! RecoveryAvailability::configured()) {
            throw new LogicException('Credential recovery is unavailable.');
        }

        $brokerConfig = config('auth.passwords.users');
        $connection = (new User)->getConnection();

        if (! in_array($connection->getDriverName(), ['sqlite', 'mysql', 'pgsql'], true)
            || ($connection->getDriverName() !== 'sqlite' && $connection->transactionLevel() !== 0)
            || $connection->getConfig('read') !== null
            || $connection->getConfig('write') !== null
            || config('auth.defaults.passwords') !== 'users'
            || ($brokerConfig['driver'] ?? 'database') !== 'database'
            || ($brokerConfig['provider'] ?? null) !== 'users'
            || ($brokerConfig['table'] ?? null) !== 'password_reset_tokens'
            || config('auth.providers.users.driver') !== 'enabled-users'
            || config('auth.providers.users.model') !== User::class
            || config('session.driver') !== 'database'
            || config('session.table') !== 'sessions'
            || ($brokerConfig['connection'] ?? $connection->getName()) !== $connection->getName()
            || (config('session.connection') ?? $connection->getName()) !== $connection->getName()) {
            throw new LogicException('Unsupported credential recovery configuration.');
        }

        if ($connection->getDriverName() === 'mysql') {
            $tables = array_map(
                static fn (string $table): string => $connection->getTablePrefix().$table,
                [(new User)->getTable(), 'password_reset_tokens', 'sessions'],
            );
            $transactionalTables = $connection->query()->fromRaw('information_schema.tables')
                ->where('table_schema', $connection->getDatabaseName())
                ->whereIn('table_name', $tables)
                ->where('engine', 'InnoDB')
                ->count();

            if ($transactionalTables !== count($tables)) {
                throw new LogicException('Unsupported credential recovery configuration.');
            }
        }

        // Resolve from checked configuration instead of reusing a cached broker.
        $broker = (new PasswordBrokerManager(app()))->broker('users');

        if (! $broker instanceof PasswordBroker) {
            throw new LogicException('Unsupported credential recovery configuration.');
        }

        $repository = $broker->getRepository();

        if (! $repository instanceof DatabaseTokenRepository || $repository->getConnection() !== $connection) {
            throw new LogicException('Unsupported credential recovery configuration.');
        }

        $email = Str::lower(trim($email));

        try {
            return $connection->transaction(function () use ($broker, $connection, $email, $operation): mixed {
                $user = User::query()->where('email', $email)->lockForUpdate()->first();

                if ($user === null || $user->requires_setup || Gate::forUser($user)->denies('access-admin')) {
                    return null;
                }

                return $operation($broker, $user, $connection);
            });
        } catch (QueryException) {
            // Query exception messages can include recovery data in SQL bindings.
            throw new RuntimeException('Credential recovery failed.');
        }
    }
}
