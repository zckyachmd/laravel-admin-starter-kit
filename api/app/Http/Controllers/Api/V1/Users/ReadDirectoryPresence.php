<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Models\User;
use App\Platform\Realtime\DirectoryPresence;
use App\Support\PublicIds;
use Carbon\CarbonInterface;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ReadDirectoryPresence
{
    public function __invoke(Request $request, DirectoryPresence $presence): JsonResponse
    {
        abort_unless(DirectoryPresence::available($request), 404);

        // Bound expansion before validating one wildcard rule per ID.
        $query = $request->query();
        Validator::make($query, ['ids' => ['bail', 'required', 'array', 'list', 'max:50']])->validate();
        $data = Validator::make($query, ['ids.*' => [
            'bail', 'required', 'string', 'distinct', 'regex:/\A'.PublicIds::PATTERN.'\z/',
        ]])->validate();
        $ids = $data['ids'];

        // Same authenticated application scope as the directory; no names, roles, or other profile fields.
        $users = User::query()->whereKey($ids)->get(['id', 'is_disabled', 'last_seen_at'])->keyBy('id');
        $statuses = $presence->snapshot($users->reject(fn (User $user): bool => $user->is_disabled)->keys()->all());

        $rows = [];
        foreach ($ids as $id) {
            $user = $users->get($id);
            if ($user instanceof User) {
                $lastSeen = $user->getAttribute('last_seen_at');
                $rows[] = [
                    'id' => $id,
                    'presence' => $statuses[$id] ?? null,
                    'last_seen_at' => $lastSeen instanceof CarbonInterface ? $lastSeen->toISOString() : null,
                ];
            }
        }

        return response()->json(['data' => $rows]);
    }
}
