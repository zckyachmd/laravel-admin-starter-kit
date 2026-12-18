<?php

namespace App\Platform\Notifications;

use App\Actions\Account\GetAccountPreferences;
use App\Models\User;
use App\Models\WebPushSubscription;
use App\Platform\WebPush\WebPushConfiguration;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Facades\DB;

final class NotificationAlertDelivery
{
    public const int FOREGROUND_LEASE_SECONDS = 4;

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
    public static function reserveForeground(MorphMany $inbox, string $id, string $key, string $receipt): bool
    {
        $inbox = (clone $inbox)->where('created_at', '>=', now()->subMinute());

        $eligible = (clone $inbox)->reorder()->whereKey($id)->whereNull('read_at')->getQuery()->toBase()
            ->select('notifications.id')->selectRaw('? AS recipient_key, ? AS channel, ? AS receipt_hash, ? AS lease_expires_at',
                [$key, 'reserved', hash('sha256', $receipt), now()->addSeconds(self::FOREGROUND_LEASE_SECONDS)]);

        return DB::transaction(fn (): bool => DB::table('notification_alert_deliveries')
            ->insertOrIgnoreUsing(['notification_id', 'recipient_key', 'channel', 'receipt_hash', 'lease_expires_at'], $eligible) === 1, 3);
    }

    /** @param MorphMany<DatabaseNotification, User> $inbox */
    public static function acknowledgeForeground(MorphMany $inbox, string $id, string $key, string $receipt): bool
    {
        return DB::table('notification_alert_deliveries')
            ->whereIn('notification_id', (clone $inbox)->reorder()->whereKey($id)->select('notifications.id')->toBase())
            ->where('recipient_key', $key)->where('channel', 'reserved')
            ->where('receipt_hash', hash('sha256', $receipt))->where('lease_expires_at', '>', now())
            ->update(['channel' => 'foreground', 'receipt_hash' => null, 'lease_expires_at' => null]) === 1;
    }

    /** @param MorphMany<DatabaseNotification, User> $inbox */
    public static function claimPush(MorphMany $inbox, string $id, WebPushSubscription $subscription, User $recipient, string $vapidPublicKey, ?string $teamId, NotificationType $type): bool
    {
        // The registration may have been revoked or rotated since it was selected by the worker.
        $current = self::activeSubscriptions($recipient, $vapidPublicKey)
            ->whereKey($subscription->getKey())
            ->where('p256dh', $subscription->getRawOriginal('p256dh'))
            ->where('auth', $subscription->getRawOriginal('auth'));

        $eligible = (clone $inbox)->whereExists($current->toBase())->reorder()->whereKey($id)->whereNull('read_at')->getQuery()->toBase()
            ->select('notifications.id');
        $key = self::subscriptionKey($subscription->endpoint_hash);

        return DB::transaction(function () use ($eligible, $key, $recipient, $teamId, $type): bool {
            // Match the registration, removal, and preference-write lock order.
            $currentRecipient = User::query()->whereKey($recipient->getKey())->lockForUpdate()->first();
            if ($currentRecipient === null || ! InboxScope::allows($currentRecipient, $teamId, $type)
                || ! app(GetAccountPreferences::class)($currentRecipient)['web_push_enabled']) {
                return false;
            }

            $deliveries = DB::table('notification_alert_deliveries');
            if ((clone $deliveries)->insertOrIgnoreUsing(['notification_id', 'recipient_key', 'channel'],
                (clone $eligible)->selectRaw('? AS recipient_key, ? AS channel', [$key, 'push'])) === 1) {
                return true;
            }

            return $deliveries->whereIn('notification_id', $eligible)->where('recipient_key', $key)
                ->where('channel', 'reserved')->where('lease_expires_at', '<=', now())
                ->update(['channel' => 'push', 'receipt_hash' => null, 'lease_expires_at' => null]) === 1;
        }, 3);
    }

    private static function subscriptionKey(string $endpointHash): string
    {
        return hash('sha256', 'web-push:'.$endpointHash);
    }

    public static function hasReservation(string $notificationId, WebPushSubscription $subscription): bool
    {
        return DB::table('notification_alert_deliveries')->where('notification_id', $notificationId)
            ->where('recipient_key', self::subscriptionKey($subscription->endpoint_hash))
            ->where('channel', 'reserved')->exists();
    }
}
