<?php

namespace App\Providers;

use App\Actions\Auth\SendConfiguredMemberInvitation;
use App\Actions\Auth\SendLocalMemberInvitation;
use App\Actions\Auth\SendMemberInvitation;
use App\Auth\EnabledUserProvider;
use App\Http\Middleware\RequireInvitationContext;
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
        $this->app->bind(SendMemberInvitation::class, fn (Application $app): SendMemberInvitation => RequireInvitationContext::preview()
            ? $app->make(SendLocalMemberInvitation::class)
            : $app->make(SendConfiguredMemberInvitation::class));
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
