<?php

use App\Http\Middleware\ApplySessionApiPolicy;
use App\Http\Middleware\CheckPasskeySignInSession;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Http\Request;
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
        $middleware->web(append: [CheckPasskeySignInSession::class]);
        $middleware->redirectGuestsTo(fn (Request $request): string => route(
            'portal.login',
            $request->query('lang') === 'id' ? ['lang' => 'id'] : [],
        ));
        // Keep CSRF validation before API authentication when the api and web groups are combined.
        $middleware->prependToPriorityList(AuthenticatesRequests::class, PreventRequestForgery::class);
        $middleware->prependToPriorityList(AuthenticatesRequests::class, ApplySessionApiPolicy::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
        $exceptions->respond(function (Response $response): Response {
            if (request()->routeIs('api.v1.auth.*', 'api.v1.account.*', 'api.v1.portal.*')) {
                $response->headers->set('Cache-Control', 'private, no-store');
            }

            if (request()->routeIs('portal.accept-invitation', 'api.v1.auth.invitations.*', 'api.v1.portal.users.invitations.*', 'portal.recovery.*', 'api.v1.auth.recovery.*')) {
                $response->headers->set('Cache-Control', 'private, no-store');
                $response->headers->set('Referrer-Policy', 'no-referrer');
            }

            return $response;
        });
    })->create();
