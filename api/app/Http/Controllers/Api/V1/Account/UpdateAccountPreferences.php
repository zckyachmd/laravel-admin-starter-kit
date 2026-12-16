<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\GetAccountPreferences;
use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Account\UpdateAccountPreferencesRequest;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Platform\Activity\SettingsAudit;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class UpdateAccountPreferences extends Controller
{
    public function __invoke(UpdateAccountPreferencesRequest $request, GetAccountPreferences $readPreferences, SettingsAudit $audit): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        abort_unless($request->header('X-Expected-Account') === (string) $user->id, 409);
        $preferences = $request->safe()->only(['preferences'])['preferences'];

        DB::transaction(function () use ($user, $preferences, $readPreferences, $audit, $request): void {
            $recordPushChange = array_key_exists('web_push_enabled', $preferences);
            if ($recordPushChange) {
                // Lock a row that always exists, even before a user has saved any preferences.
                User::query()->lockForUpdate()->findOrFail($user->id);
            }

            $before = $recordPushChange ? $readPreferences($user)['web_push_enabled'] : null;

            DB::table('user_preferences')->upsert(
                ['user_id' => $user->id] + $preferences + GetAccountPreferences::DEFAULTS,
                ['user_id'],
                array_keys($preferences),
            );

            if ($before !== null) {
                $audit->webPushPreferenceChanged($user, $before, $preferences['web_push_enabled'], TraceApiRequest::requestId($request));
            }
        });

        return response()->json(['data' => $readPreferences($user)]);
    }
}
