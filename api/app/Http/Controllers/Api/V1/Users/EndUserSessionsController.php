<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Users\EndUserSessions;
use App\Http\Requests\V1\Users\EndUserSessionsRequest;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Support\PublicIds;
use Illuminate\Http\JsonResponse;

final class EndUserSessionsController
{
    public function __invoke(EndUserSessionsRequest $request, string $user, EndUserSessions $sessions): JsonResponse
    {
        $actor = $request->user('web');
        abort_unless($actor instanceof User, 403);
        $body = $request->validated();
        $ended = $sessions->handle($actor->id, PublicIds::userKey($user), $body['password'], $body['totp_code'] ?? null,
            $body['reason'] ?? null, TraceApiRequest::requestId($request));

        return response()->json(['data' => ['sessions_ended' => $ended]]);
    }
}
