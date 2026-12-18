<?php

namespace App\Providers;

use App\Actions\Teams\InvitationAvailability;
use App\Actions\Teams\SendConfiguredTeamInvitation;
use App\Actions\Teams\SendLocalTeamInvitation;
use App\Actions\Teams\SendTeamInvitation;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Auth\EnabledUserProvider;
use App\Rules\AccountEmail;
use App\Rules\NewAccountPassword;
use App\Support\PublicIds;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Foundation\Application;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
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
        $this->app->bind(SendTeamInvitation::class, fn (Application $app): SendTeamInvitation => InvitationAvailability::preview()
            ? $app->make(SendLocalTeamInvitation::class)
            : $app->make(SendConfiguredTeamInvitation::class));
        Fortify::ignoreRoutes();
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Route::bind('user', static fn (string $value): string => (string) PublicIds::userKey($value));

        Auth::provider('enabled-users', fn (Application $app, array $config) => new EnabledUserProvider(
            $app['hash'], $config['model'],
        ));

        Password::defaults(fn (): Password => new NewAccountPassword);

        Gate::define('access-admin', fn (User $user): bool => app(PortalPermissions::class)->allows($user));

        Gate::define(PermissionCatalog::MANAGE_OWN_ACCOUNT, fn (User $user): bool => app(PortalPermissions::class)->allows($user, PermissionCatalog::MANAGE_OWN_ACCOUNT)
            || (config('auth.access.team_workspace_enabled') === true
                && app(TeamPermissions::class)->allowsInAnyTeam($user, PermissionCatalog::MANAGE_OWN_ACCOUNT)));
        Gate::define('subscribe-own-device', fn (User $user): bool => $user->can('access-admin') || $user->can(PermissionCatalog::MANAGE_OWN_ACCOUNT));

        foreach (PermissionCatalog::builtInPermissions() as $capability) {
            if (! in_array($capability, [PermissionCatalog::ACCESS, PermissionCatalog::MANAGE_OWN_ACCOUNT], true)) {
                Gate::define($capability, fn (User $user): bool => app(PortalPermissions::class)->allows($user, $capability));
            }
        }

        RateLimiter::for('auth-factor', static function (Request $request) {
            $account = $request->session()->get('login.id');
            $expiresAt = $request->session()->get('auth.totp.expires_at');
            if ($request->user() !== null || ! is_int($account) || ! is_int($expiresAt) || $expiresAt <= now()->timestamp) {
                return Limit::none();
            }

            // Both methods finish the same password-confirmed login and share its existing attempt budget.
            return Limit::perMinute(5)->by((string) $account);
        });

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
