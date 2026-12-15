<?php

namespace App\Http\Controllers\Api\V1\Access;

use App\Actions\Access\ManagePortalAccessRequests;
use App\Http\Resources\V1\Access\PortalAccessRequestResource;
use App\Models\PortalAccessRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OwnAccessRequestController
{
    public function show(Request $request, ManagePortalAccessRequests $requests): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        abort_if($request->session()->has('login.id'), 403);
        $requests->authorizeRequester($user);
        $entry = PortalAccessRequest::query()->where('user_id', $user->id)->latest('id')->first();

        return response()->json(['data' => $entry === null ? null : PortalAccessRequestResource::own($entry)]);
    }

    public function store(Request $request, ManagePortalAccessRequests $requests): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        abort_if($request->session()->has('login.id'), 403);
        $requests->authorizeRequester($user);
        $reason = $request->validate(['reason' => ['required', 'string', 'max:500']])['reason'];
        $entry = $requests->submit($user, $reason);

        return response()->json(['data' => PortalAccessRequestResource::own($entry)], 201);
    }
}
