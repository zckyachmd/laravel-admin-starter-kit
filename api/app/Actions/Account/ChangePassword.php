<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\SessionInvalidation;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class ChangePassword
{
    public function __invoke(int|string $userId, string $currentPassword, string $password, ?string $currentSession = null): void
    {
        $connection = DB::connection();
        $connection->transaction(function () use ($connection, $userId, $currentPassword, $password, $currentSession): void {
            $user = User::query()->lockForUpdate()->find($userId);
            abort_if($user === null, 401);
            Gate::forUser($user)->authorize(PermissionCatalog::MANAGE_OWN_ACCOUNT);

            $hash = $user->getAuthPassword();
            if (! Hash::check($currentPassword, $hash)) {
                throw ValidationException::withMessages(['current_password' => __('auth.failed')]);
            }

            if (Hash::check($password, $hash)) {
                throw ValidationException::withMessages([
                    'password' => __('validation.different', ['attribute' => 'password', 'other' => 'current password']),
                ]);
            }

            // The hashed cast otherwise accepts hash-shaped plaintext as an existing hash.
            $user->password = Hash::make($password);
            $user->setRememberToken(null);
            abort_unless($user->save(), 500);

            $connection->table('password_reset_tokens')->where('email', $user->email)->delete();

            if (config('session.driver') === 'database' && $user->getConnection() === $connection
                && (config('session.connection') ?? $connection->getName()) === $connection->getName()) {
                $sessions = $connection->table(config('session.table'))->where('user_id', $user->getKey());
                if ($currentSession !== null) {
                    $sessions->where('id', '!=', $currentSession);
                }
                SessionInvalidation::delete($sessions);
            }
        });
    }
}
