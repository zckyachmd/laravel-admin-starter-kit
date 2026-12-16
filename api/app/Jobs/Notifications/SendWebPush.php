<?php

namespace App\Jobs\Notifications;

use App\Actions\Account\GetAccountPreferences;
use App\Models\User;
use App\Models\WebPushSubscription;
use App\Platform\Notifications\InboxScope;
use App\Platform\Notifications\NotificationType;
use App\Platform\WebPush\WebPushConfiguration;
use App\Platform\WebPush\WebPushTransport;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Throwable;

final class SendWebPush implements ShouldQueue
{
    use Queueable;

    public int $timeout = 45;

    public int $tries = 1;

    private ?int $teamId = null;

    public function __construct(
        public readonly string $notificationId,
        public readonly int $recipientId,
        public readonly int $queuedAt,
        public readonly NotificationType $type,
        ?int $teamId = null,
    ) {
        $this->teamId = $teamId;
        $this->onQueue('web-push');
    }

    public function handle(WebPushTransport $transport): void
    {
        $vapid = WebPushConfiguration::vapid();
        if ($vapid === null || now()->timestamp - $this->queuedAt > 300) {
            return;
        }

        $recipient = User::query()->find($this->recipientId);
        if ($recipient === null || ! InboxScope::allows($recipient, $this->teamId, $this->type)) {
            return;
        }

        if (! app(GetAccountPreferences::class)($recipient)['web_push_enabled']) {
            return;
        }

        $payload = json_encode($this->type->pushMessage($this->teamId), JSON_THROW_ON_ERROR);

        $started = hrtime(true);
        $counts = [
            'accepted' => 0,
            'expired' => 0,
            'provider_rejected' => 0,
            'provider_transient' => 0,
            'transport_unavailable' => 0,
        ];
        $subscriptions = WebPushSubscription::query()
            ->where('user_id', $this->recipientId)
            ->where('vapid_fingerprint', hash('sha256', $vapid['publicKey']))
            ->where(fn ($row) => $row->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->limit(8)->get();
        if ($subscriptions->isEmpty() || $recipient->notifications()->reorder()->whereKey($this->notificationId)
            ->where('type', $this->type->value)->where('team_id', $this->teamId)
            ->whereNull('read_at')->whereNull('alert_channel')->update(['alert_channel' => 'push']) !== 1) {
            return;
        }

        foreach ($subscriptions as $subscription) {
            if ($this->teamId !== null && ! InboxScope::allows($recipient, $this->teamId, $this->type)) {
                break;
            }
            try {
                $status = $transport->send($subscription, $payload, $vapid);
                if ($status === 404 || $status === 410) {
                    WebPushSubscription::query()->whereKey($subscription->getKey())
                        ->where('p256dh', $subscription->getRawOriginal('p256dh'))->delete();
                    $counts['expired']++;
                } elseif ($status === null) {
                    $counts['transport_unavailable']++;
                } elseif ($status >= 200 && $status < 300) {
                    $counts['accepted']++;
                } elseif ($status === 429 || ($status >= 500 && $status < 600)) {
                    $counts['provider_transient']++;
                } else {
                    $counts['provider_rejected']++;
                }
            } catch (Throwable) {
                // Provider errors may contain endpoint, auth material or response bodies.
                $counts['transport_unavailable']++;
            }
        }

        if (array_sum($counts) === 0) {
            return;
        }

        $context = $counts + ['duration_ms' => (int) ((hrtime(true) - $started) / 1_000_000)];
        if ($counts['provider_rejected'] + $counts['provider_transient'] + $counts['transport_unavailable'] > 0) {
            Log::warning('portal.web_push.delivery', $context);
        } else {
            Log::info('portal.web_push.delivery', $context);
        }
    }
}
