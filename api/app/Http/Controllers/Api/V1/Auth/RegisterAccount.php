<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Models\User;
use App\Rules\AccountEmail;
use App\Rules\NewAccountPassword;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class RegisterAccount
{
    public static function available(Request $request): bool
    {
        return config('auth.registration_enabled') === true
            && config('session.secure') === true
            && config('app.debug') === false
            && $request->isSecure()
            && $request->getSchemeAndHttpHost() === config('app.url');
    }

    public function __invoke(Request $request): Response
    {
        abort_unless(self::available($request), 404);
        abort_unless($request->isJson() && $request->header('Origin') === config('app.url'), 403);
        abort_if($request->user('web') !== null || $request->session()->has('login.id'), 409);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => AccountEmail::rules(limitFirst: true),
            'password' => NewAccountPassword::inputRules(confirmed: true),
        ]);

        try {
            $user = new User(['name' => $data['name'], 'email' => strtolower($data['email']), 'password' => $data['password']]);
            $user->saveOrFail();
        } catch (UniqueConstraintViolationException) {
            // Do not reveal whether an address is already registered.
        }

        return response()->noContent(202);
    }
}
