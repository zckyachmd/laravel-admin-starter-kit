<?php

namespace App\Platform\Mail;

use Illuminate\Support\Facades\Log;
use Throwable;

final class DeliveryLog
{
    public static function record(string $event, ?string $requestId, string $outcome): void
    {
        try {
            Log::log(str_ends_with($outcome, 'failed') ? 'warning' : 'info', $event, [
                'request_id' => $requestId,
                'outcome' => $outcome,
            ]);
        } catch (Throwable) {
            // Diagnostics must not change a delivery outcome or cause a duplicate retry.
        }
    }
}
