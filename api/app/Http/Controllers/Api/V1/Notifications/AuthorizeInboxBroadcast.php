<?php

namespace App\Http\Controllers\Api\V1\Notifications;

use App\Http\Requests\V1\Notifications\AuthorizeInboxBroadcastRequest;
use App\Platform\Notifications\InboxScope;
use App\Platform\Notifications\RealtimeInbox;
use Illuminate\Broadcasting\Broadcasters\PusherBroadcaster;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Http\JsonResponse;

final class AuthorizeInboxBroadcast
{
    public function __invoke(AuthorizeInboxBroadcastRequest $request, BroadcastManager $broadcast): JsonResponse
    {
        abort_if(RealtimeInbox::capability($request) === null, 503);
        $scope = InboxScope::forRequest($request);

        // This endpoint deliberately authorizes just the authenticated reviewer's
        // channel. No wildcard channels or other authorization requests are signed.
        abort_unless($request->validated('channel_name') === 'private-'.RealtimeInbox::channel($scope->user->getKey(), $scope->teamId), 403);
        $broadcaster = $broadcast->connection('reverb');
        abort_unless($broadcaster instanceof PusherBroadcaster, 503);

        return response()->json($broadcaster->validAuthenticationResponse($request, true));
    }
}
