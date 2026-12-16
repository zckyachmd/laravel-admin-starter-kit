<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Platform\Auth\SessionRealtime;
use App\Platform\Notifications\RealtimeInbox;
use Illuminate\Broadcasting\Broadcasters\PusherBroadcaster;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AuthorizeSessionBroadcast
{
    public function __invoke(Request $request, BroadcastManager $broadcast): JsonResponse
    {
        abort_if(RealtimeInbox::capability($request) === null, 503);
        $data = $request->validate([
            'socket_id' => ['required', 'string', 'regex:/\A[0-9]{1,20}\.[0-9]{1,20}\z/'],
            'channel_name' => ['required', 'string', 'regex:/\Aprivate-auth\.session\.[a-f0-9]{64}\z/'],
        ]);
        abort_unless(hash_equals('private-'.SessionRealtime::channel($request->session()->getId()), $data['channel_name']), 403);

        $broadcaster = $broadcast->connection('reverb');
        abort_unless($broadcaster instanceof PusherBroadcaster, 503);

        return response()->json($broadcaster->validAuthenticationResponse($request, true));
    }
}
