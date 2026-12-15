<?php

namespace App\Http\Controllers\Api\V1\Notifications;

use App\Http\Requests\V1\Notifications\AuthorizeInboxBroadcastRequest;
use App\Models\User;
use App\Platform\Notifications\RealtimeInbox;
use Illuminate\Broadcasting\Broadcasters\PusherBroadcaster;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Http\JsonResponse;

final class AuthorizeInboxBroadcast
{
    public function __invoke(AuthorizeInboxBroadcastRequest $request, BroadcastManager $broadcast): JsonResponse
    {
        abort_if(RealtimeInbox::capability($request) === null, 503);
        $user = $request->user('web');
        abort_unless($user instanceof User, 401);

        // This endpoint deliberately authorizes just the authenticated reviewer's
        // channel. No wildcard channels or other authorization requests are signed.
        abort_unless($request->validated('channel_name') === 'private-'.RealtimeInbox::channel($user->getKey()), 403);
        $broadcaster = $broadcast->connection('reverb');
        abort_unless($broadcaster instanceof PusherBroadcaster, 503);

        return response()->json($broadcaster->validAuthenticationResponse($request, true));
    }
}
