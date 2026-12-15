<?php

namespace App\Providers;

use App\Actions\Account\SendConfiguredRecoveryMessage;
use App\Actions\Account\SendRecoveryLogMessage;
use App\Actions\Account\SendRecoveryMessage;
use App\Actions\Auth\SendConfiguredMemberInvitation;
use App\Actions\Auth\SendLocalMemberInvitation;
use App\Actions\Auth\SendMemberInvitation;
use App\Http\Middleware\RequireInvitationContext;
use App\Http\Middleware\RequireRecoveryContext;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\EnabledUserProvider;
use App\Rules\AccountEmail;
use App\Rules\NewAccountPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Foundation\Application;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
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
        $this->app->bind(SendRecoveryMessage::class, fn (Application $app): SendRecoveryMessage => RequireRecoveryContext::preview()
            ? $app->make(SendRecoveryLogMessage::class)
            : $app->make(SendConfiguredRecoveryMessage::class));
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Auth::provider('enabled-users', fn (Application $app, array $config) => new EnabledUserProvider(
            $app['hash'], $config['model'],
        ));

        Password::defaults(fn (): Password => new NewAccountPassword);

        Gate::define('access-admin', fn (User $user): bool => app(PortalPermissions::class)->allows($user));

        foreach (PermissionCatalog::builtInPermissions() as $capability) {
            if ($capability !== PermissionCatalog::ACCESS) {
                Gate::define($capability, fn (User $user): bool => app(PortalPermissions::class)->allows($user, $capability));
            }
        }

        RateLimiter::for('local-recovery', function (Request $request): array {
            $email = $request->json('email');
            $email = is_string($email) && strlen($email) <= AccountEmail::MAX_LENGTH ? strtolower(trim($email)) : '';
            $scope = $request->route()->getName();

            return [
                Limit::perMinute(10)->by($scope.':ip:'.$request->ip()),
                Limit::perMinute(5)->by($scope.':email:'.hash_hmac('sha256', $email, config('app.key'))),
            ];
        });
    }
}
