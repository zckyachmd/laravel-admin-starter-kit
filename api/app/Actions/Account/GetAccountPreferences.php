<?php

namespace App\Actions\Account;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class GetAccountPreferences
{
    /** @return array{locale: string, theme: string, web_push_enabled: bool, timezone: string|null} */
    public function __invoke(User $user): array
    {
        $preferences = DB::table('user_preferences')
            ->where('user_id', $user->id)
            ->first(['locale', 'theme', 'web_push_enabled', 'timezone']);

        return [
            'locale' => $preferences->locale ?? 'en',
            'theme' => $preferences->theme ?? 'system',
            'web_push_enabled' => (bool) ($preferences->web_push_enabled ?? true),
            'timezone' => $preferences->timezone ?? null,
        ];
    }
}
