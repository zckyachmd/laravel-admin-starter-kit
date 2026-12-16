<?php

namespace App\Http\Controllers\Api\V1\Auth;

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
    public function __invoke(PasswordRecoveryRequest $request): JsonResponse
    {
        $email = $request->validated('email');
        $requestId = TraceApiRequest::requestId($request);
        $connection = RecoveryAvailability::deliveryQueue();
        abort_if($connection === null, 404);

        try {
            // Account lookup, token issuance, and mail delivery run only in the worker.
            Bus::dispatch((new DeliverPasswordRecovery($email, now()->addMinutes(5)->timestamp, $requestId))
                ->onConnection($connection)->onQueue(DeliverPasswordRecovery::QUEUE));
        } catch (Throwable) {
            DeliveryLog::record('account.recovery.delivery', $requestId, 'enqueue_failed');
        }

        return response()->json([
            'message' => __('recovery.request_accepted'),
        ], 202);
    }
}
