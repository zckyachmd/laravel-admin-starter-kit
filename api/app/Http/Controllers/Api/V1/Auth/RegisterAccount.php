<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Account\AccountEmailAvailability;
use App\Actions\Account\ManageAccountEmail;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Rules\AccountEmail;
use App\Rules\AccountUsername;
use App\Rules\NewAccountPassword;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

final class RegisterAccount
{
    public static function available(Request $request): bool
    {
        return config('auth.registration_enabled') === true
            && AccountEmailAvailability::deliveryMailer($request) !== null
            && AccountEmailAvailability::queueConnection() !== null;
    }

    public function __invoke(Request $request, ManageAccountEmail $email): Response
    {
        abort_unless(self::available($request), 404);
        abort_unless($request->isJson() && $request->header('Origin') === config('app.url'), 403);
        abort_if($request->user('web') !== null || $request->session()->has('login.id'), 409);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'username' => ['required', ...AccountUsername::rules()],
            'email' => AccountEmail::rules(limitFirst: true),
            'password' => NewAccountPassword::inputRules(confirmed: true),
        ]);

        try {
            DB::transaction(function () use ($request, $data, $email): void {
                $user = new User(['name' => $data['name'], 'email' => strtolower($data['email']), 'password' => $data['password']]);
                $user->username = AccountUsername::normalize($data['username']);
                $user->saveOrFail();
                $email->startRegistration($user, TraceApiRequest::requestId($request));
            });
        } catch (UniqueConstraintViolationException) {
            // Keep the same response for registered addresses and unavailable usernames.
        }

        return response()->noContent(202);
    }
}
