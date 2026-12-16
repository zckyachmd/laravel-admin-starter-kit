<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Account\AccountEmailAvailability;
use App\Actions\Users\AssistUserEmailVerification;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class UserSecurityRecoveryController
{
    public function show(Request $request, int $user, AssistUserEmailVerification $verification): JsonResponse
    {
        $actor = $request->user('web');
        abort_unless($actor instanceof User && ! $request->session()->has('login.id'), 403);

        $target = User::query()->findOrFail($user);

        return response()->json(['data' => [
            'can_resend_verification' => $this->available($request) && $verification->eligible($actor, $target),
            'can_disable_passkeys' => false,
            'can_disable_totp' => false,
        ]]);
    }

    public function resend(Request $request, int $user, AssistUserEmailVerification $verification): Response
    {
        $actor = $request->user('web');
        abort_unless($actor instanceof User && ! $request->session()->has('login.id')
            && $request->isJson() && $request->header('Origin') === config('app.url'), 403);
        abort_unless($this->available($request), 503);
        abort_unless($request->json()->all() === [], 422);

        $verification->handle($actor->id, $user, TraceApiRequest::requestId($request));

        return response()->noContent();
    }

    private function available(Request $request): bool
    {
        return AccountEmailAvailability::deliveryMailer($request) !== null && AccountEmailAvailability::queueConnection() !== null;
    }
}
