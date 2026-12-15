<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Account\SendAccountRecoveryLink;
use App\Http\Middleware\RequireRecoveryContext;
use App\Http\Requests\V1\Auth\PasswordRecoveryRequest;
use App\Jobs\Auth\DeliverPasswordRecovery;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Log;
use Throwable;

class RequestPasswordReset
{
    public function __invoke(PasswordRecoveryRequest $request, SendAccountRecoveryLink $send): JsonResponse
    {
        $email = $request->validated('email');
        $preview = RequireRecoveryContext::preview();
        $connection = RequireRecoveryContext::deliveryQueue();
        abort_if(! $preview && $connection === null, 404);

        try {
            if ($preview) {
                $send->handle($email);
            } else {
                // The guest request never looks up an account, issues a token, or contacts the mail transport.
                Bus::dispatch((new DeliverPasswordRecovery($email, now()->addMinutes(5)->timestamp))
                    ->onConnection($connection)->onQueue(DeliverPasswordRecovery::QUEUE));
            }
        } catch (Throwable) {
            Log::warning($preview ? 'Account recovery preview delivery failed.' : 'Account recovery queue dispatch failed.');
        }

        return response()->json([
            'message' => $preview ? __('recovery.preview_accepted') : __('recovery.request_accepted'),
        ], 202);
    }
}
