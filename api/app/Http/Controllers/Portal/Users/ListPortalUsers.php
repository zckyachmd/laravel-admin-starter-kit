<?php

namespace App\Http\Controllers\Portal\Users;

use App\Http\Middleware\RequireInvitationContext;
use App\Http\Requests\Portal\Users\ListPortalUsersRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;

class ListPortalUsers
{
    public function __invoke(ListPortalUsersRequest $request): JsonResponse
    {
        $filters = $request->validated();
        $users = User::query()->forPortalDirectory($filters['q'] ?? '', $filters['status'] ?? null)->paginate(
            perPage: (int) ($filters['per_page'] ?? 25),
            columns: ['id', 'name', 'email', 'is_admin', 'is_disabled', 'requires_setup'],
            page: (int) ($filters['page'] ?? 1),
        );

        return response()->json([
            'data' => $users->getCollection()->map(static fn (User $user): array => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'is_admin' => $user->is_admin,
                'is_disabled' => $user->is_disabled,
                ...($user->requires_setup ? ['requires_setup' => true] : []),
            ]),
            'meta' => [
                'current_page' => $users->currentPage(),
                'last_page' => $users->lastPage(),
                'per_page' => $users->perPage(),
                'total' => $users->total(),
                ...(RequireInvitationContext::availableFor($request) ? [
                    'invitation_available' => true,
                    'invitation_email_available' => RequireInvitationContext::preview() || RequireInvitationContext::deliveryMailer() !== null,
                ] : []),
            ],
        ]);
    }
}
