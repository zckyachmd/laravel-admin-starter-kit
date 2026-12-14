<?php

namespace App\Http\Controllers\Auth;

use App\Actions\Account\RecoverAdminCredentials;
use App\Actions\Account\SendRecoveryMessage;
use App\Http\Requests\Auth\PasswordRecoveryRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Throwable;

class RequestPasswordReset
{
    public function __invoke(
        PasswordRecoveryRequest $request,
        RecoverAdminCredentials $credentials,
        SendRecoveryMessage $notify,
    ): JsonResponse {
        $email = $request->validated('email');
        $token = $credentials->issue($email);

        if ($token !== null) {
            $link = config('app.url').route('portal.recovery.reset', absolute: false).'#'.http_build_query([
                'email' => $email,
                'token' => $token,
            ], encoding_type: PHP_QUERY_RFC3986);

            try {
                $notify($email, $link);
            } catch (Throwable) {
                // Keep the guest result generic; admin diagnostics must not include recipients, links, or token values.
                Log::warning('Local account recovery preview delivery failed.');
            }
        }

        return response()->json(['message' => 'If eligible, check the private password reset preview inbox.'], 202);
    }
}
