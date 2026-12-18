<?php

use App\Http\Middleware\ApplySessionApiPolicy;
use App\Http\Middleware\ApplySessionCookieLifetime;
use App\Http\Middleware\CheckMfaReplacementSession;
use App\Http\Middleware\CheckPasskeySignInSession;
use App\Http\Middleware\DiscardLegacySessionIdentity;
use App\Http\Middleware\ReportPendingTotp;
use App\Http\Middleware\TraceApiContext;
use App\Http\Middleware\TrustDevelopmentTls;
use App\Listeners\TraceApiRequest;
use App\Platform\PortalPaths;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Symfony\Component\HttpFoundation\Response;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prepend([TrustDevelopmentTls::class, TraceApiContext::class]);
        $middleware->authenticateSessions();
        $middleware->web(prepend: [ApplySessionCookieLifetime::class], append: [DiscardLegacySessionIdentity::class, CheckMfaReplacementSession::class, CheckPasskeySignInSession::class]);
        $middleware->appendToPriorityList(StartSession::class, DiscardLegacySessionIdentity::class);
        // Wrap the native session middleware to adjust the resulting cookie lifetime.
        $middleware->prependToPriorityList(StartSession::class, ApplySessionCookieLifetime::class);
        // Laravel's session middleware resolves a guest location even when the response is JSON.
        $middleware->redirectGuestsTo(fn (): string => PortalPaths::path('login'));
        // Keep CSRF validation before API authentication when the api and web groups are combined.
        $middleware->prependToPriorityList(AuthenticatesRequests::class, PreventRequestForgery::class);
        $middleware->prependToPriorityList(AuthenticatesRequests::class, ApplySessionApiPolicy::class);
        $middleware->prependToPriorityList(AuthenticatesRequests::class, ReportPendingTotp::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api', 'api/*') || $request->expectsJson(),
        );
        $exceptions->report(
            // API 5xx metadata is emitted in respond() once the status is known.
            // Laravel's default reporter includes exception messages and stack traces.
            fn (Throwable $exception): ?bool => request()->is('api', 'api/*') ? false : null,
        );
        $exceptions->respond(function (Response $response, Throwable $exception, Request $request): Response {
            if ($request->is('api', 'api/*')) {
                if ($response->getStatusCode() >= 500) {
                    TraceApiRequest::logFailure($request, $response->getStatusCode(), $exception);
                }

                return ApplySessionApiPolicy::protectResponse($request, $response);
            }

            return $response;
        });
    })->create();
