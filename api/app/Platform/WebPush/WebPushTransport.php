<?php

namespace App\Platform\WebPush;

use App\Models\WebPushSubscription;
use GuzzleHttp\Client;
use GuzzleHttp\Psr7\HttpFactory;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;
use Psr\Log\NullLogger;

class WebPushTransport
{
    /**
     * Return only the response status, never the capability URL or remote body.
     *
     * @param  array{subject: string, publicKey: string, privateKey: string}  $vapid
     */
    public function send(WebPushSubscription $subscription, string $payload, array $vapid): ?int
    {
        if (app()->environment('testing') || ! WebPushEndpoint::allowed($subscription->endpoint)) {
            return null;
        }

        $http = new Client([
            'allow_redirects' => false,
            'http_errors' => false,
            'verify' => true,
            'connect_timeout' => 2,
            'timeout' => 4,
            'proxy' => '',
        ]);
        $factory = new HttpFactory;
        $sender = new WebPush(
            ['VAPID' => $vapid],
            ['TTL' => 300, 'urgency' => 'normal'],
            client: $http,
            requestFactory: $factory,
            streamFactory: $factory,
            // Laravel converts the library's optional GMP/BCMath notice into an exception.
            // Keep provider diagnostics out of logs; the queue job reports sanitized failures.
            logger: new NullLogger,
        );

        return $sender->sendOneNotification(Subscription::create([
            'endpoint' => $subscription->endpoint,
            'publicKey' => $subscription->p256dh,
            'authToken' => $subscription->auth,
            'contentEncoding' => 'aes128gcm',
        ]), $payload)->getResponse()?->getStatusCode();
    }
}
