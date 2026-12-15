<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Auth\Access\PortalCapability;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class ChangePassword
{
    public function __invoke(int|string $userId, string $currentPassword, string $password): void
    {
        DB::transaction(function () use ($userId, $currentPassword, $password): void {
            $user = User::query()->lockForUpdate()->find($userId);
            abort_if($user === null, 401);
            Gate::forUser($user)->authorize(PortalCapability::ManageOwnAccount->value);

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

            DB::table('password_reset_tokens')->where('email', $user->email)->delete();
        });
    }
}
