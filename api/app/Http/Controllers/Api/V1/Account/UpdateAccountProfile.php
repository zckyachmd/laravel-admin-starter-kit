<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Account\UpdateAccountProfileRequest;
use App\Models\User;
use App\Platform\Auth\Access\PortalCapability;
use Illuminate\Http\JsonResponse;

class UpdateAccountProfile extends Controller
{
    public function __invoke(UpdateAccountProfileRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $connection = $user->getConnection();
        $name = $request->validated('profile.name');
        $updated = $connection->transaction(function () use ($connection, $user, $name): User {
            $account = User::query()->lockForUpdate()->find($user->id);
            abort_unless($account?->can(PortalCapability::ManageOwnAccount->value), 403);

            if ($account->name !== $name) {
                $account->name = $name;
                abort_unless($account->save(), 500);
                $connection->table('account_profile_audits')->insert([
                    'actor_id' => $account->id,
                    'created_at' => now('UTC'),
                ]);
            }

            return $account;
        }, attempts: 3);

        return response()->json(['data' => $updated->only(['id', 'name', 'email'])]);
    }
}
