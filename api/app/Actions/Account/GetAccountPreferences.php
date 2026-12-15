<?php

namespace App\Actions\Account;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class GetAccountPreferences
{
    /** @return array{locale: string, theme: string} */
    public function __invoke(User $user): array
    {
        $preferences = DB::table('account_preferences')
            ->where('user_id', $user->id)
            ->first(['locale', 'theme']);

        return ['locale' => $preferences->locale ?? 'en', 'theme' => $preferences->theme ?? 'system'];
    }
}
