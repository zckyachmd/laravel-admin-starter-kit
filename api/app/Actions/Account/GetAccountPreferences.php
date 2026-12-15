<?php

namespace App\Actions\Account;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class GetAccountPreferences
{
    /** @return array{locale: string, theme: string, web_push_enabled: bool} */
    public function __invoke(User $user): array
    {
        $preferences = DB::table('account_preferences')
            ->where('user_id', $user->id)
            ->first(['locale', 'theme', 'web_push_enabled']);

        return [
            'locale' => $preferences->locale ?? 'en',
            'theme' => $preferences->theme ?? 'system',
            'web_push_enabled' => (bool) ($preferences->web_push_enabled ?? true),
        ];
    }
}
