<?php

namespace App\Http\Controllers\Api\V1\Access;

use App\Actions\Access\ManagePortalAccessRequests;
use App\Http\Resources\V1\Access\PortalAccessRequestResource;
use App\Models\PortalAccessRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PortalAccessRequestsController
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'status' => ['sometimes', 'in:pending,resolved'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ]);
        $query = PortalAccessRequest::query()->with('user:id,name,email');
        if (($data['status'] ?? 'pending') === 'pending') {
            $query->whereNull('resolved_at');
        } else {
            $query->whereNotNull('resolved_at');
        }
        $page = $query->latest('id')->paginate(25);

        return response()->json([
            'data' => $page->getCollection()->map(PortalAccessRequestResource::forAdmin(...))->all(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
        ]);
    }

    public function resolve(Request $request, int $accessRequest, ManagePortalAccessRequests $requests): JsonResponse
    {
        $actor = $request->user();
        abort_unless($actor instanceof User, 401);
        $entry = $requests->resolve($actor->id, $accessRequest);

        return response()->json(['data' => PortalAccessRequestResource::forAdmin($entry)]);
    }
}
