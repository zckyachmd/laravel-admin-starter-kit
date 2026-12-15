<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Platform\Auth\PortalSessionPersistence;
use App\Rules\AccountUsername;
use App\Rules\BcryptPasswordInput;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class PrepareLoginRequest
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_if($request->user() !== null, 409, __('auth.session_active'));

        $remember = $request->input('remember', false);
        if (! is_bool($remember)) {
            throw ValidationException::withMessages(['remember' => __('validation.boolean', ['attribute' => 'remember'])]);
        }

        $request->attributes->set(PortalSessionPersistence::SESSION_KEY, $remember);
        // A Fortify recaller can recreate a revoked session. Persist only our database session cookie.
        $request->merge(['remember' => false]);

        if (is_string($password = $request->input('password'))
            && ! BcryptPasswordInput::accepts($password)) {
            throw ValidationException::withMessages(['email' => [__('auth.failed')]]);
        }

        if (array_key_exists('username', $request->all())) {
            abort_if(array_key_exists('email', $request->all()), 422, __('auth.failed'));

            $username = Validator::make(['username' => $request->input('username')], [
                'username' => ['required', ...AccountUsername::rules()],
            ])->validate()['username'];
            $username = AccountUsername::normalize($username);
            $email = User::query()->where('username', $username)->value('email');
            // Known aliases share Fortify's normal email-based attempt limit and credential path.
            $request->merge(['email' => $email ?? $username]);
        }

        return $next($request);
    }
}
