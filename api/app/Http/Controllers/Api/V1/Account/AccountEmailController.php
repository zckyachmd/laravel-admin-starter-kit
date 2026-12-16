<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\AccountEmailAvailability;
use App\Actions\Account\ManageAccountEmail;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Rules\AccountEmail;
use App\Rules\BcryptPasswordInput;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Str;

final class AccountEmailController
{
    public function show(Request $request, ManageAccountEmail $email): JsonResponse
    {
        $account = $this->account($request);

        return response()->json(['data' => $email->status($account) + [
            'can_deliver' => AccountEmailAvailability::deliveryMailer($request) !== null && AccountEmailAvailability::queueConnection() !== null,
        ]]);
    }

    public function request(Request $request, ManageAccountEmail $email): Response
    {
        $account = $this->mutation($request);
        $validated = $request->validate([
            'email' => AccountEmail::rules(limitFirst: true),
            'current_password' => BcryptPasswordInput::rules(),
        ]);
        $email->request($account, TraceApiRequest::requestId($request), Str::lower(trim($validated['email'])), $validated['current_password']);

        return response()->noContent();
    }

    public function resend(Request $request, ManageAccountEmail $email): Response
    {
        $account = $this->mutation($request);
        $email->resend($account, TraceApiRequest::requestId($request));

        return response()->noContent();
    }

    public function confirm(Request $request, ManageAccountEmail $email): Response
    {
        $account = $this->mutation($request);
        $validated = $request->validate(['token' => ['required', 'string', 'regex:/\A[0-9a-f]{64}\z/D']]);
        $email->confirm($account, $validated['token']);

        return response()->noContent();
    }

    private function mutation(Request $request): User
    {
        $account = $this->account($request);
        $mailer = AccountEmailAvailability::deliveryMailer($request);
        abort_if($mailer === null, 503);
        abort_unless($request->isJson() && $request->header('Origin') === config('app.url'), 403);
        abort_unless($request->header('X-Expected-Account') === (string) $account->id, 409);

        return $account;
    }

    private function account(Request $request): User
    {
        $account = $request->user('web');
        abort_unless($account instanceof User && ! $account->is_disabled && ! $account->requires_setup
            && ! $request->session()->has('login.id'), 403);

        return $account;
    }
}
