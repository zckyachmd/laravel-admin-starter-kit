<?php

namespace App\Providers;

use App\Auth\EnabledUserProvider;
use App\Models\User;
use Illuminate\Foundation\Application;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;
use Laravel\Fortify\Fortify;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        Fortify::ignoreRoutes();
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Auth::provider('enabled-users', fn (Application $app, array $config) => new EnabledUserProvider(
            $app['hash'], $config['model'],
        ));

        Password::defaults(fn (): Password => Password::min((int) config('account.password_min_length')));

        Gate::define('access-admin', fn (User $user): bool => $user->is_admin && ! $user->is_disabled);
    }
}
