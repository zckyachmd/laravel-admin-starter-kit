<?php

namespace App\Http\Controllers\Admin\Users;

use App\Http\Requests\Admin\Users\ListAdminUsersRequest;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;

class ListAdminUsers
{
    public function __invoke(ListAdminUsersRequest $request): JsonResponse
    {
        $filters = $request->validated();
        $query = User::query();

        if (($search = $filters['q'] ?? '') !== '') {
            $pattern = '%'.strtr($search, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';

            $query->where(function (Builder $query) use ($pattern): void {
                $query->whereRaw("LOWER(name) LIKE LOWER(?) ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(email) LIKE LOWER(?) ESCAPE '!'", [$pattern]);
            });
        }

        if (isset($filters['status'])) {
            $query->where('is_disabled', $filters['status'] === 'disabled');
        }

        $users = $query->orderBy('name')->orderBy('id')->paginate(
            perPage: (int) ($filters['per_page'] ?? 25),
            columns: ['id', 'name', 'email', 'is_admin', 'is_disabled'],
            page: (int) ($filters['page'] ?? 1),
        );

        return response()->json([
            'data' => $users->getCollection()->map(static fn (User $user): array => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'is_admin' => $user->is_admin,
                'is_disabled' => $user->is_disabled,
            ]),
            'meta' => [
                'current_page' => $users->currentPage(),
                'last_page' => $users->lastPage(),
                'per_page' => $users->perPage(),
                'total' => $users->total(),
            ],
        ]);
    }
}
