<?php

namespace App\Http\Middleware;

use App\Actions\Teams\ManageTeamInvitations;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final readonly class RequireTeamInvitations
{
    public function __construct(private ManageTeamInvitations $invitations) {}

    public function handle(Request $request, Closure $next): Response
    {
        abort_unless($this->invitations->enabled(), 404);

        return $next($request);
    }
}
