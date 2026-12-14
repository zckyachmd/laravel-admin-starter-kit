<?php

namespace App\Http\Controllers;

use App\Http\Requests\ChangeAccountPasswordRequest;
use App\Models\User;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class ChangeAccountPassword extends Controller
{
    public function __invoke(ChangeAccountPasswordRequest $request): Response
    {
        DB::transaction(function () use ($request): void {
            $user = User::query()->lockForUpdate()->find($request->user('web')->getAuthIdentifier());
            abort_if($user === null, 401);
            Gate::forUser($user)->authorize('access-admin');

            $hash = $user->getAuthPassword();
            if (! Hash::check($request->validated('credentials.current_password'), $hash)) {
                throw ValidationException::withMessages(['current_password' => __('auth.failed')]);
            }

            $password = $request->validated('credentials.password');
            if (Hash::check($password, $hash)) {
                throw ValidationException::withMessages([
                    'password' => __('validation.different', ['attribute' => 'password', 'other' => 'current password']),
                ]);
            }

            // The hashed cast otherwise accepts hash-shaped plaintext as an existing hash.
            $user->password = Hash::make($password);
            $user->setRememberToken(null);
            abort_unless($user->save(), 500);
        });

        Auth::guard('web')->logoutCurrentDevice();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }
}
