<?php

namespace App\Jobs;

use App\Models\User;
use App\Models\WebPushSubscription;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\PortalPaths;
use App\Platform\Push\WebPushConfiguration;
use App\Platform\Push\WebPushTransport;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Throwable;

final class SendPortalWebPush implements ShouldQueue
{
    use Queueable;

    public int $timeout = 45;

    public int $tries = 1;

    public function __construct(public readonly int $recipientId, public readonly int $queuedAt)
    {
        $this->onQueue('web-push');
    }

    public function handle(WebPushTransport $transport): void
    {
        $vapid = WebPushConfiguration::vapid();
        if ($vapid === null || now()->timestamp - $this->queuedAt > 300) {
            return;
        }

        $recipient = User::query()->find($this->recipientId);
        if ($recipient === null || Gate::forUser($recipient)->denies(PermissionCatalog::CHANGE_MEMBER_STATUS)) {
            return;
        }

        // Lock-screen messages deliberately exclude account and request details.
        $payload = json_encode([
            'title' => 'New access request',
            'body' => 'Open the Portal to review.',
            'url' => PortalPaths::path('users'),
        ], JSON_THROW_ON_ERROR);

        $failed = 0;
        foreach (WebPushSubscription::query()
            ->where('user_id', $this->recipientId)
            ->where('vapid_fingerprint', hash('sha256', $vapid['publicKey']))
            ->where(fn ($row) => $row->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->limit(8)->get() as $subscription) {
            try {
                $status = $transport->send($subscription, $payload, $vapid);
                if ($status === 404 || $status === 410) {
                    WebPushSubscription::query()->whereKey($subscription->getKey())
                        ->where('p256dh', $subscription->getRawOriginal('p256dh'))->delete();
                } elseif ($status === null || $status < 200 || $status >= 300) {
                    $failed++;
                }
            } catch (Throwable) {
                // Provider errors may contain endpoint, auth material or response bodies.
                $failed++;
            }
        }

        if ($failed > 0) {
            Log::warning('One or more Portal push deliveries failed.', ['count' => $failed]);
        }
    }
}
