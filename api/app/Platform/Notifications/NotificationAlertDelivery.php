<?php

namespace App\Platform\Notifications;

use App\Models\User;
use App\Models\WebPushSubscription;
use App\Platform\WebPush\WebPushConfiguration;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Facades\DB;

final class NotificationAlertDelivery
{
    public static function foregroundKey(User $recipient, string $installationId, ?string $endpointHash): string
    {
        $vapid = $endpointHash === null ? null : WebPushConfiguration::vapid();

        if ($vapid !== null && self::activeSubscriptions($recipient, $vapid['publicKey'])
            ->where('endpoint_hash', $endpointHash)->exists()) {
            return self::subscriptionKey($endpointHash);
        }

        return hash('sha256', 'installation:'.strtolower($installationId));
    }

    /** @return Builder<WebPushSubscription> */
    public static function activeSubscriptions(User $recipient, string $vapidPublicKey): Builder
    {
        return WebPushSubscription::query()
            ->where('user_id', $recipient->getKey())
            ->where('vapid_fingerprint', hash('sha256', $vapidPublicKey))
            ->where(fn (Builder $rows) => $rows->whereNull('expires_at')->orWhere('expires_at', '>', now()));
    }

    /** @param MorphMany<DatabaseNotification, User> $inbox */
    public static function claimForeground(MorphMany $inbox, string $id, string $key): bool
    {
        $inbox = (clone $inbox)->where('created_at', '>=', now()->subMinute());

        return self::claim($inbox, $id, $key, 'foreground');
    }

    /** @param MorphMany<DatabaseNotification, User> $inbox */
    public static function claimPush(MorphMany $inbox, string $id, WebPushSubscription $subscription, User $recipient, string $vapidPublicKey): bool
    {
        // The registration may have been revoked or rotated since it was selected by the worker.
        $current = self::activeSubscriptions($recipient, $vapidPublicKey)
            ->whereKey($subscription->getKey())
            ->where('p256dh', $subscription->getRawOriginal('p256dh'))
            ->where('auth', $subscription->getRawOriginal('auth'));

        return self::claim((clone $inbox)->whereExists($current->toBase()), $id, self::subscriptionKey($subscription->endpoint_hash), 'push');
    }

    private static function subscriptionKey(string $endpointHash): string
    {
        return hash('sha256', 'web-push:'.$endpointHash);
    }

    /** @param MorphMany<DatabaseNotification, User> $inbox */
    private static function claim(MorphMany $inbox, string $id, string $key, string $channel): bool
    {
        $eligible = (clone $inbox)->reorder()->whereKey($id)->whereNull('read_at')->getQuery()->toBase()
            ->select('notifications.id')->selectRaw('? AS recipient_key, ? AS channel', [$key, $channel]);

        // The predicate and insert share one statement. The unique key is the decision for both channels.
        return DB::transaction(fn (): bool => DB::table('notification_alert_deliveries')
            ->insertOrIgnoreUsing(['notification_id', 'recipient_key', 'channel'], $eligible) === 1, 3);
    }
}
