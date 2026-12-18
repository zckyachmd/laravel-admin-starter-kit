<?php

namespace App\Http\Controllers\Api\V1\Notifications;

use App\Http\Requests\V1\Notifications\AuthorizeInboxBroadcastRequest;
use App\Models\Team;
use App\Platform\Notifications\InboxScope;
use App\Platform\Notifications\RealtimeInbox;
use App\Platform\Realtime\ReverbTransport;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Http\JsonResponse;

final class AuthorizeInboxBroadcast
{
    public function __invoke(AuthorizeInboxBroadcastRequest $request, BroadcastManager $broadcast): JsonResponse
    {
        abort_if(ReverbTransport::capability($request) === null, 503);
        $scope = InboxScope::forRequest($request);

        // This endpoint deliberately authorizes just the authenticated reviewer's
        // channel. No wildcard channels or other authorization requests are signed.
        abort_unless($request->validated('channel_name') === 'private-'.RealtimeInbox::channel($scope->user->public_id, $request->attributes->get(Team::class)?->public_id), 403);

        return ReverbTransport::signPrivateSubscription($request, $broadcast);
    }
}
