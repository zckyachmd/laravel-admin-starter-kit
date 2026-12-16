<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Account\SendAccountRecoveryLink;
use App\Http\Requests\V1\Auth\PasswordRecoveryRequest;
use App\Jobs\Auth\DeliverPasswordRecovery;
use App\Listeners\TraceApiRequest;
use App\Platform\Auth\RecoveryAvailability;
use App\Platform\Mail\DeliveryLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Bus;
use Throwable;

class RequestPasswordReset
{
    public function __invoke(PasswordRecoveryRequest $request, SendAccountRecoveryLink $send): JsonResponse
    {
        $email = $request->validated('email');
        $requestId = TraceApiRequest::requestId($request);
        $preview = RecoveryAvailability::preview();
        $connection = RecoveryAvailability::deliveryQueue();
        abort_if(! $preview && $connection === null, 404);

        try {
            if ($preview) {
                $send->handle($email);
            } else {
                // The guest request never looks up an account, issues a token, or contacts the mail transport.
                Bus::dispatch((new DeliverPasswordRecovery($email, now()->addMinutes(5)->timestamp, $requestId))
                    ->onConnection($connection)->onQueue(DeliverPasswordRecovery::QUEUE));
            }
        } catch (Throwable) {
            DeliveryLog::record('account.recovery.delivery', $requestId, $preview ? 'preview_failed' : 'enqueue_failed');
        }

        return response()->json([
            'message' => $preview ? __('recovery.preview_accepted') : __('recovery.request_accepted'),
        ], 202);
    }
}
