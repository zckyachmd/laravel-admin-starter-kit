<?php

namespace App\Listeners;

use App\Models\User;
use Illuminate\Auth\Events\Login;
use Illuminate\Support\Facades\Auth;

final class RecordExplicitLogin
{
    public function handle(Login $event): void
    {
        if ($event->guard !== 'web' || ! $event->user instanceof User
            || ! request()->routeIs('api.v1.auth.login', 'api.v1.auth.totp.complete', 'api.v1.auth.totp.redeem', 'api.v1.auth.passkeys.sign-in')
            || Auth::guard('web')->viaRemember()) {
            return;
        }

        $now = now();
        User::query()->toBase()->where('id', $event->user->id)
            ->where(fn ($query) => $query->whereNull('last_login_at')->orWhere('last_login_at', '<', $now))
            ->update(['last_login_at' => $now]);
    }
}
