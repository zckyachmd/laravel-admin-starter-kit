<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Platform\Realtime\DirectoryPresence;
use App\Platform\Realtime\ReverbTransport;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AuthorizePresenceBroadcast
{
    public function __invoke(Request $request, BroadcastManager $broadcast): JsonResponse
    {
        abort_unless(DirectoryPresence::available($request), 404);
        $data = $request->validate([
            'socket_id' => ['required', 'string', 'regex:/\A[0-9]{1,20}\.[0-9]{1,20}\z/'],
            'channel_name' => ['required', 'string'],
        ]);
        abort_unless($data['channel_name'] === 'private-'.DirectoryPresence::CHANNEL, 403);

        return ReverbTransport::signPrivateSubscription($request, $broadcast);
    }
}
