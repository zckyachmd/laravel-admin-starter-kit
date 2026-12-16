<?php

namespace App\Http\Controllers\Api\V1\WebPush;

use App\Http\Requests\V1\WebPush\DeleteWebPushSubscriptionRequest;
use App\Http\Requests\V1\WebPush\StoreWebPushSubscriptionRequest;
use App\Models\User;
use App\Models\WebPushSubscription;
use App\Platform\WebPush\WebPushConfiguration;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class WebPushSubscriptionsController
{
    public function config(Request $request): JsonResponse
    {
        $vapid = WebPushConfiguration::vapid();

        $hash = $request->query('endpoint_hash');
        $registered = $vapid !== null
            && is_string($hash) && preg_match('/\A[0-9a-f]{64}\z/', $hash) === 1
            && WebPushSubscription::query()
                ->where('user_id', $request->user()?->getAuthIdentifier())
                ->where('endpoint_hash', $hash)
                ->where('vapid_fingerprint', hash('sha256', $vapid['publicKey']))
                ->where(fn ($row) => $row->whereNull('expires_at')->orWhere('expires_at', '>', now()))
                ->exists();

        return response()->json(['data' => [
            'enabled' => $vapid !== null,
            'public_key' => $vapid['publicKey'] ?? null,
            'registered' => $registered,
        ]]);
    }

    public function store(StoreWebPushSubscriptionRequest $request): Response
    {
        $vapid = WebPushConfiguration::vapid();
        abort_if($vapid === null, 503, 'Device notifications are not enabled.');

        $data = $request->validated();
        $actor = $request->user();
        abort_unless($actor instanceof User, 401);
        $hash = hash('sha256', $data['endpoint']);
        $fingerprint = hash('sha256', $vapid['publicKey']);

        try {
            DB::transaction(function () use ($actor, $hash, $data, $fingerprint): void {
                User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();

                $subscription = WebPushSubscription::query()->where('endpoint_hash', $hash)->first();
                abort_if($subscription !== null && (string) $subscription->user_id !== (string) $actor->getKey(), 409,
                    'This device subscription cannot be used for the current account.');

                $subscriptions = WebPushSubscription::query()->where('user_id', $actor->getKey());
                (clone $subscriptions)->where('endpoint_hash', '!=', $hash)
                    ->where(fn ($row) => $row->where('expires_at', '<=', now())->orWhere('vapid_fingerprint', '!=', $fingerprint))
                    ->delete();
                abort_if($subscription === null && $subscriptions->count() >= 8, 409,
                    'This account has reached its device subscription limit.');

                ($subscription ?? new WebPushSubscription(['user_id' => $actor->getKey(), 'endpoint_hash' => $hash]))->fill([
                    'endpoint' => $data['endpoint'],
                    'p256dh' => $data['keys']['p256dh'],
                    'auth' => $data['keys']['auth'],
                    'vapid_fingerprint' => $fingerprint,
                    'expires_at' => isset($data['expirationTime']) ? Carbon::createFromTimestampMs((int) $data['expirationTime'], 'UTC') : null,
                ])->save();
            }, 3);
        } catch (UniqueConstraintViolationException) {
            // A concurrent registration by a different account must not take over an endpoint.
            abort(409, 'This device subscription cannot be used for the current account.');
        }

        return response()->noContent();
    }

    public function destroy(DeleteWebPushSubscriptionRequest $request): Response
    {
        $actor = $request->user();
        abort_unless($actor instanceof User, 401);
        $hash = hash('sha256', $request->validated('endpoint'));

        DB::transaction(function () use ($actor, $hash): void {
            User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            WebPushSubscription::query()->where('user_id', $actor->getKey())->where('endpoint_hash', $hash)->delete();
        }, 3);

        return response()->noContent();
    }
}
