<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Platform\Auth\TotpContext;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

final class CheckMfaReplacementSession
{
    public function handle(Request $request, Closure $next): Response
    {
        $revision = $request->session()->get(TotpContext::REPLACEMENT_SESSION_REVISION);
        if ($revision === null) {
            return $next($request);
        }

        $user = $request->user('web');
        if (is_int($revision) && $user instanceof User
            && User::query()->whereKey($user->id)->where('mfa_revision', $revision)->exists()) {
            return $next($request);
        }

        Auth::guard('web')->logoutCurrentDevice();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['message' => __('Unauthenticated.')], 401)
            ->header('Cache-Control', 'private, no-store');
    }
}
