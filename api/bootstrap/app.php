<?php

use App\Http\Middleware\ApplyPortalSessionCookiePolicy;
use App\Http\Middleware\ApplySessionApiPolicy;
use App\Http\Middleware\CheckPasskeySignInSession;
use App\Listeners\TraceApiRequest;
use App\Platform\PortalPaths;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->authenticateSessions();
        $middleware->web(prepend: [ApplyPortalSessionCookiePolicy::class], append: [CheckPasskeySignInSession::class]);
        // Wrap the native session middleware to adjust the resulting cookie lifetime.
        $middleware->prependToPriorityList(StartSession::class, ApplyPortalSessionCookiePolicy::class);
        // Laravel's session middleware resolves a guest location even when the response is JSON.
        $middleware->redirectGuestsTo(fn (): string => PortalPaths::path('login'));
        // Keep CSRF validation before API authentication when the api and web groups are combined.
        $middleware->prependToPriorityList(AuthenticatesRequests::class, PreventRequestForgery::class);
        $middleware->prependToPriorityList(AuthenticatesRequests::class, ApplySessionApiPolicy::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api', 'api/*') || $request->expectsJson(),
        );
        $exceptions->report(function (PDOException $exception): ?bool {
            if (! request()->is('api', 'api/*')) {
                return null;
            }

            // SQL and driver error messages can contain request data and credentials.
            $sqlstate = (string) $exception->getCode();
            Log::error('portal.http.database_failure', [
                'request_id' => TraceApiRequest::requestId(request()),
                'sqlstate' => preg_match('/\A[A-Z0-9]{5}\z/', $sqlstate) === 1 ? $sqlstate : null,
            ]);

            return false;
        });
        $exceptions->respond(function (Response $response): Response {
            if (request()->is('api', 'api/*')) {
                $response->headers->set('Cache-Control', 'private, no-store');
            }

            if (request()->routeIs('api.v1.auth.invitations.*', 'api.v1.portal.users.invitations.*', 'api.v1.auth.recovery.*')) {
                $response->headers->set('Cache-Control', 'private, no-store');
                $response->headers->set('Referrer-Policy', 'no-referrer');
            }

            return $response;
        });
    })->create();
