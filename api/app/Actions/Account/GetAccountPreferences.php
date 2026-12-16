<?php

namespace App\Actions\Account;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class GetAccountPreferences
{
    public const array DEFAULTS = ['locale' => 'en', 'theme' => 'system', 'web_push_enabled' => true, 'timezone' => null];

    /** @return array{locale: string, theme: string, web_push_enabled: bool, timezone: string|null} */
    public function __invoke(User $user): array
    {
        $preferences = DB::table('user_preferences')
            ->where('user_id', $user->id)
            ->first(['locale', 'theme', 'web_push_enabled', 'timezone']);

        return [
            'locale' => $preferences->locale ?? self::DEFAULTS['locale'],
            'theme' => $preferences->theme ?? self::DEFAULTS['theme'],
            'web_push_enabled' => (bool) ($preferences->web_push_enabled ?? self::DEFAULTS['web_push_enabled']),
            'timezone' => $preferences->timezone ?? self::DEFAULTS['timezone'],
        ];
    }
}
